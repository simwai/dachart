import { createHash } from 'node:crypto'

import { inject, injectable } from 'tsyringe'
import { DATABASE, DATA_SOURCE_REGISTRY } from '../composition-tokens.js'

import { type EntityManager, type Repository } from 'typeorm'

import { candleSourceSchema, type CandleSource } from '@dachart/shared/candle-schemas.js'
import { type CommunityOutcome } from '@dachart/shared/community-outcome.type.js'
import { paramSetInputsSchema } from '@dachart/shared/param-set-inputs.js'
import { type ParamSetInputs } from '@dachart/shared/param-set-inputs.type.js'
import { type SaveParamRunRequest } from '@dachart/shared/save-param-run-request.js'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'
import { CommunityBestEntity } from '../db/community-best-entity.js'
import { CommunityBestHistoryEntity } from '../db/community-best-history-entity.js'
import { CommunityBestHolderEntity } from '../db/community-best-holder-entity.js'
import { PublicationEntity } from '../db/publication-entity.js'
import { UserEntity } from '../db/user-entity.js'
import { type DataSourceRegistry } from '../data/data-source-registry.js'

import { type CommunityBestRecord } from './community-best-record.interface.js'

/**
 * Community Best (design B.3–B.5): one reigning champion per key
 * (script version x exchange x symbol x timeframe). A completed
 * run that passes the gates challenges the champion of its key in
 * a single transaction: win and it replaces the champion whole
 * (the old stand moves to history), lose and only the champion's
 * challenge_count grows. The tuning knobs live here, nowhere else.
 */

/** Minimum closed trades a challenger needs: below this, chance
 * dominates the score (design B.4 gate 1). */
export const MIN_CLOSED_TRADES = 30

/** Minimum data-window length a challenger needs, in days. */
export const MIN_WINDOW_DAYS = 180

/** Minimum bars a challenger's window must cover. */
export const MIN_BAR_COUNT = 500

/** A champion whose data window ended more than this many days
 * ago is expired: no longer served, though its row stays. */
export const EXPIRY_DAYS = 180

/** Fallback comparison: the two windows must overlap by at least
 * this ratio of the shorter window. */
export const MIN_OVERLAP_RATIO = 0.8

/** Fallback comparison: the window ends may be at most this many
 * days apart. */
export const MAX_END_GAP_DAYS = 14

/** Fallback comparison: the challenger's window must be at least
 * this ratio of the champion's window length. */
export const MIN_CHALLENGER_WINDOW_RATIO = 0.8

const DAY_MS = 86_400_000

interface ChampionKey {
  readonly scriptKey: string
  readonly exchange: string
  readonly symbolId: string
  readonly timeframe: string
}

function decodeInputs(row: CommunityBestEntity): ParamSetInputs | undefined {
  try {
    const parsed = paramSetInputsSchema.safeParse(JSON.parse(row.inputs) as unknown)
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

function toRecord(row: CommunityBestEntity, inputs: ParamSetInputs): CommunityBestRecord {
  return {
    scriptKey: row.scriptKey,
    exchange: row.exchange,
    symbolId: row.symbolId,
    timeframe: row.timeframe,
    inputs,
    scoreKind: 'stern',
    score: row.score,
    oosScore: row.oosScore,
    netProfitPct: row.netProfitPct,
    maxDrawdownPct: row.maxDrawdownPct,
    closedTrades: row.closedTrades,
    windowFirstBarMs: row.windowFirstBarMs,
    windowLastBarMs: row.windowLastBarMs,
    barCount: row.barCount,
    runType: row.runType === 'walk-forward' ? 'walk-forward' : 'optimisation',
    contributorCount: row.contributorCount,
    challengeCount: row.challengeCount,
    runAtMs: row.runAtMs,
  }
}

/** The score a stored champion fights with in the fallback
 * comparison: its out-of-sample score when it has one (a
 * walk-forward champion's stored fold score is in-sample and must
 * not defend the title), otherwise its window score. */
function championEffectiveScore(row: CommunityBestEntity): number {
  return row.oosScore ?? row.score
}

function windowsCompatible(
  challenger: { first: number; last: number },
  champion: { first: number; last: number },
): boolean {
  const overlapMs =
    Math.min(challenger.last, champion.last) - Math.max(challenger.first, champion.first)
  const challengerMs = challenger.last - challenger.first
  const championMs = champion.last - champion.first
  const shorterMs = Math.min(challengerMs, championMs)
  if (shorterMs <= 0 || overlapMs < MIN_OVERLAP_RATIO * shorterMs) {
    return false
  }
  if (Math.abs(challenger.last - champion.last) > MAX_END_GAP_DAYS * DAY_MS) {
    return false
  }
  return challengerMs >= MIN_CHALLENGER_WINDOW_RATIO * championMs
}

@injectable()
export class CommunityBestService {
  private readonly _db: Database
  private readonly _registry: DataSourceRegistry | undefined

  constructor(
    @inject(DATABASE) db: Database,
    @inject(DATA_SOURCE_REGISTRY) registry?: DataSourceRegistry,
  ) {
    this._db = db
    this._registry = registry
  }

  /**
   * Run one title challenge for a freshly stored run. Called by the
   * controller after ParamSetService.recordRun created a new entry;
   * a re-upload never reaches this method. Returns 'none' when no
   * challenge was attempted (missing Community Best fields, opted
   * out, script not published), 'gated' when a quality gate refused
   * the run, and the fight's result otherwise. The whole fight —
   * gates, read, compare, write — runs in ONE transaction so two
   * uploads racing for one key cannot both crown themselves.
   */
  async challenge(userId: number, request: SaveParamRunRequest): Promise<CommunityOutcome> {
    const { exchange, symbolId, windowFirstBarMs, windowLastBarMs, barCount } = request
    if (
      exchange === undefined ||
      symbolId === undefined ||
      windowFirstBarMs === undefined ||
      windowLastBarMs === undefined ||
      barCount === undefined
    ) {
      return 'none'
    }
    const key: ChampionKey = {
      scriptKey: request.scriptKey,
      exchange,
      symbolId,
      timeframe: request.timeframe,
    }
    return this._db.transaction(async (manager) => {
      const user = await manager.getRepository(UserEntity).findOne({
        where: { id: userId },
        select: { id: true, communityBestOptOut: true },
      })
      if (!user || user.communityBestOptOut === 1) {
        return 'none' as const
      }
      // Only published scripts feed the global cache (design B.7e):
      // a private script's winning inputs must not leak to everyone
      // who knows its source hash. The server has no script_key
      // column anywhere -- script_key is the client-computed SHA-256
      // of the source, and a publication stores its own source
      // snapshot -- so the resolution is: hash each publication's
      // snapshot source and compare. Publications are few (curated
      // community scripts), so this is one query plus a hash per
      // publication, not a scan over private scripts.
      if (!(await this._isPublished(manager, request.scriptKey))) {
        return 'none' as const
      }
      const gated = this._gateViolation(request, {
        windowFirstBarMs,
        windowLastBarMs,
        barCount,
      })
      if (gated) {
        return 'gated' as const
      }
      // The score the challenger fights with: a walk-forward run's
      // stored score is its last fold's TRAINING score; only the
      // stitched out-of-sample score may fight for a title.
      const effectiveScore =
        request.runType === 'walk-forward' ? (request.oosScore ?? undefined) : request.score
      if (effectiveScore === undefined || effectiveScore === null) {
        return 'gated' as const
      }
      const bestRepo = manager.getRepository(CommunityBestEntity)
      const champion = await bestRepo.findOne({ where: key })
      const now = epochSecondsNow()
      if (!champion) {
        await bestRepo.save({
          ...key,
          inputs: JSON.stringify(request.inputs),
          scoreKind: 'stern',
          score: request.score as number,
          oosScore: request.runType === 'walk-forward' ? (request.oosScore ?? null) : null,
          netProfitPct: request.netProfitPct ?? null,
          maxDrawdownPct: request.maxDrawdownPct ?? null,
          closedTrades: request.closedTrades as number,
          windowFirstBarMs,
          windowLastBarMs,
          barCount,
          runType: request.runType,
          contributorCount: 1,
          challengeCount: 0,
          runAtMs: request.runAtMs,
          createdAt: now,
          updatedAt: now,
        })
        await manager.getRepository(CommunityBestHolderEntity).save({ ...key, userId })
        return 'champion' as const
      }
      const rescore = request.championRescore
      let wins: boolean
      let rescoreForHistory: number | null
      if (rescore !== undefined && rescore !== null) {
        // The honest fight: the challenger client re-evaluated the
        // champion's inputs on the challenger's exact window, so
        // both scores describe the same data and only the
        // parameters differ.
        wins = effectiveScore > rescore
        rescoreForHistory = rescore
      } else if (
        windowsCompatible(
          { first: windowFirstBarMs, last: windowLastBarMs },
          { first: champion.windowFirstBarMs, last: champion.windowLastBarMs },
        )
      ) {
        wins = effectiveScore > championEffectiveScore(champion)
        rescoreForHistory = null
      } else {
        // No rescore and the windows are not comparable: the run
        // cannot take the title. It is reported as 'challenged',
        // but it never fought, so challenge_count does not move
        // and no history row is written (history holds dethroned
        // champions, not non-fights).
        return 'challenged' as const
      }
      if (!wins) {
        champion.challengeCount += 1
        champion.updatedAt = now
        await bestRepo.save(champion)
        return 'challenged' as const
      }
      await this._archiveChampion(manager, champion, rescoreForHistory, now)
      const holderRepo = manager.getRepository(CommunityBestHolderEntity)
      const holder = await holderRepo.findOne({ where: key })
      // contributor_count approximation, honestly scoped: the
      // holder table names only the CURRENT holder, so "has this
      // account ever held this key before" is not derivable from
      // stored state. v1 counts +1 on every title change to a
      // different account than the current holder, +0 when the
      // reigning holder re-wins its own key; an account that held
      // the key, lost it and wins it back is counted twice.
      const contributorDelta = holder !== null && holder.userId === userId ? 0 : 1
      await bestRepo.save({
        ...champion,
        inputs: JSON.stringify(request.inputs),
        scoreKind: 'stern',
        score: request.score as number,
        oosScore: request.runType === 'walk-forward' ? (request.oosScore ?? null) : null,
        netProfitPct: request.netProfitPct ?? null,
        maxDrawdownPct: request.maxDrawdownPct ?? null,
        closedTrades: request.closedTrades as number,
        windowFirstBarMs,
        windowLastBarMs,
        barCount,
        runType: request.runType,
        contributorCount: champion.contributorCount + contributorDelta,
        challengeCount: 0,
        runAtMs: request.runAtMs,
        updatedAt: now,
      })
      await holderRepo.save({ ...key, userId })
      return 'champion' as const
    })
  }

  /**
   * The champion for one key, or undefined when there is none or
   * the reigning champion has expired (its data window ended more
   * than EXPIRY_DAYS ago). An expired row stays stored — it can
   * still be dethroned or withdrawn — it is just no longer served.
   */
  async getChampion(
    scriptKey: string,
    exchange: string,
    symbolId: string,
    timeframe: string,
  ): Promise<CommunityBestRecord | undefined> {
    const row = await this._best().findOne({
      where: { scriptKey, exchange, symbolId, timeframe },
    })
    if (!row) {
      return undefined
    }
    if (Date.now() - row.windowLastBarMs > EXPIRY_DAYS * DAY_MS) {
      return undefined
    }
    const inputs = decodeInputs(row)
    if (!inputs) {
      return undefined
    }
    return toRecord(row, inputs)
  }

  /**
   * Withdraw every title an account holds (the opt-out's second
   * half): each held champion is archived to history with a null
   * rescore and deleted, and its holder row goes with it, so the
   * key is free for the next challenger.
   */
  async withdrawForUser(userId: number): Promise<void> {
    await this._db.transaction(async (manager) => {
      const holderRepo = manager.getRepository(CommunityBestHolderEntity)
      const held = await holderRepo.find({ where: { userId } })
      const now = epochSecondsNow()
      for (const holder of held) {
        const key: ChampionKey = {
          scriptKey: holder.scriptKey,
          exchange: holder.exchange,
          symbolId: holder.symbolId,
          timeframe: holder.timeframe,
        }
        const champion = await manager.getRepository(CommunityBestEntity).findOne({ where: key })
        if (champion) {
          await this._archiveChampion(manager, champion, null, now)
          await manager.getRepository(CommunityBestEntity).delete({ id: champion.id })
        }
        await holderRepo.delete(key)
      }
    })
  }

  private async _isPublished(manager: EntityManager, scriptKey: string): Promise<boolean> {
    const publications = await manager
      .getRepository(PublicationEntity)
      .find({ select: { source: true } })
    for (const publication of publications) {
      const hash = createHash('sha256').update(publication.source, 'utf8').digest('hex')
      if (hash === scriptKey) {
        return true
      }
    }
    return false
  }

  /** True when any admission gate fails (design B.4 gate 1). The
   * server recomputes nothing; it checks consistency and
   * plausibility of the client-reported facts only. */
  private _gateViolation(
    request: SaveParamRunRequest,
    window: { windowFirstBarMs: number; windowLastBarMs: number; barCount: number },
  ): boolean {
    if (request.scoreKind !== 'stern') {
      return true
    }
    if (request.score === null || !Number.isFinite(request.score)) {
      return true
    }
    if (request.closedTrades === null || request.closedTrades < MIN_CLOSED_TRADES) {
      return true
    }
    if (window.windowLastBarMs - window.windowFirstBarMs < MIN_WINDOW_DAYS * DAY_MS) {
      return true
    }
    if (window.barCount < MIN_BAR_COUNT) {
      return true
    }
    if (window.windowLastBarMs > Date.now() + DAY_MS) {
      return true
    }
    // Exchange plausibility: the id must be shaped like a source id
    // (the canonical candle-source format) and, when the datasource
    // registry is wired, name a source the server actually serves.
    if (!candleSourceSchema.safeParse(request.exchange).success) {
      return true
    }
    if (
      this._registry &&
      this._registry.pluginFor(request.exchange as CandleSource) === undefined
    ) {
      return true
    }
    return false
  }

  private async _archiveChampion(
    manager: EntityManager,
    champion: CommunityBestEntity,
    championRescore: number | null,
    now: string,
  ): Promise<void> {
    await manager.getRepository(CommunityBestHistoryEntity).save({
      scriptKey: champion.scriptKey,
      exchange: champion.exchange,
      symbolId: champion.symbolId,
      timeframe: champion.timeframe,
      inputs: champion.inputs,
      score: champion.score,
      oosScore: champion.oosScore,
      closedTrades: champion.closedTrades,
      windowFirstBarMs: champion.windowFirstBarMs,
      windowLastBarMs: champion.windowLastBarMs,
      runAtMs: champion.runAtMs,
      championRescore,
      dethronedAt: now,
    })
  }

  private _best(): Repository<CommunityBestEntity> {
    return this._db.getRepository(CommunityBestEntity)
  }
}
