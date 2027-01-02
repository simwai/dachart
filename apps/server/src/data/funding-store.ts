import { inject, injectable } from 'tsyringe'
import { DATABASE, FUNDING_SOURCES } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'

import { Between, type Repository } from 'typeorm'

import type { FundingRatePoint } from '@dachart/shared/api-types.js'

import type { CandleSource } from '@dachart/shared/candle-schemas.js'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'

import { FundingRateEntity } from '../db/funding-rate-entity.js'

import { type FundingDataSource } from './funding-data-source.interface.js'

interface VerifiedSpan {
  sinceMs: number
  untilMs: number
}

@injectable()
export class FundingStore {
  private readonly _db: Database
  private readonly _sources: Readonly<Partial<Record<CandleSource, FundingDataSource>>>
  // The span this process has already pulled from the exchange, per
  // source and symbol. Funding history is immutable once settled, so a
  // verified span never needs a refetch -- only the parts outside it do.
  private readonly _verified = new Map<string, VerifiedSpan>()

  constructor(
    @inject(DATABASE) db: Database,
    @inject(FUNDING_SOURCES)
    sources: Readonly<Partial<Record<CandleSource, FundingDataSource>>>,
  ) {
    this._db = db
    this._sources = sources
  }

  async history(
    symbolId: string,
    sinceMs: number,
    untilMs: number,
    source: CandleSource = 'bybit',
  ): Promise<Result<readonly FundingRatePoint[], Error>> {
    const dataSource = this._sources[source]
    if (dataSource === undefined) {
      // An unregistered source has no funding feed at all; failing the
      // request keeps the tester honest instead of showing zeroes.
      return err(new Error(`funding history is not supplied for source ${source}`))
    }
    const spanKey = `${source}|${symbolId}`
    const span = this._verified.get(spanKey)
    const fetchSince = span === undefined || sinceMs < span.sinceMs ? sinceMs : span.untilMs
    const fetchUntil = span === undefined || untilMs > span.untilMs ? untilMs : span.sinceMs
    if (fetchSince <= fetchUntil) {
      const fetched = await dataSource.fetchFundingHistory(symbolId, fetchSince, fetchUntil)
      if (!fetched.ok) {
        // No stale fallback, unlike candles: serving a cached range
        // whose tail was never verified would silently understate a
        // cost figure, so a failed fetch fails the request and the
        // tester shows funding as unavailable instead of wrong.
        return fetched
      }
      await this._upsert(symbolId, source, fetched.value)
      this._verified.set(spanKey, {
        sinceMs: Math.min(sinceMs, span?.sinceMs ?? sinceMs),
        untilMs: Math.max(untilMs, span?.untilMs ?? untilMs),
      })
    }
    return ok(await this._readRange(symbolId, source, sinceMs, untilMs))
  }

  private async _readRange(
    symbolId: string,
    source: CandleSource,
    sinceMs: number,
    untilMs: number,
  ): Promise<FundingRatePoint[]> {
    const rows = await this._rates().find({
      where: { symbolId, source, timeMs: Between(sinceMs, untilMs) },
      order: { timeMs: 'ASC' },
    })
    return rows.map((row) => ({ timeMs: row.timeMs, rate: row.rate }))
  }

  private async _upsert(
    symbolId: string,
    source: CandleSource,
    points: readonly FundingRatePoint[],
  ): Promise<void> {
    if (points.length === 0) {
      return
    }
    const now = epochSecondsNow()
    const values = points.map((point) => ({
      symbolId,
      source,
      timeMs: point.timeMs,
      rate: point.rate,
      createdAt: now,
    }))
    await this._rates()
      .createQueryBuilder()
      .insert()
      .into(FundingRateEntity)
      .values(values)
      .orUpdate(['rate'], ['symbol_id', 'source', 'time_ms'])
      .execute()
  }

  private _rates(): Repository<FundingRateEntity> {
    return this._db.getRepository(FundingRateEntity)
  }
}
