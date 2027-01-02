// Community Best (design B.3–B.5): the title fight. One champion
// per key; a challenger wins on the champion's rescore on its own
// window, or — without a rescore — on a direct comparison only
// when the windows are compatible; gates refuse runs that are too
// thin, too short, in-sample or from the future; expired champions
// are not served; opting out withdraws held titles.

import { createHash } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { CommunityBestHistoryEntity } from '../apps/server/src/db/community-best-history-entity.js'
import { CommunityBestHolderEntity } from '../apps/server/src/db/community-best-holder-entity.js'
import { PublicationEntity } from '../apps/server/src/db/publication-entity.js'
import { ScriptEntity } from '../apps/server/src/db/script-entity.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { CommunityBestService } from '../apps/server/src/workspace/community-best-service.js'
import { type SaveParamRunRequest } from '../packages/shared/src/save-param-run-request.js'

const DAY_MS = 86_400_000
const NOW = Date.now()
const SOURCE = 'strategy("Community Best Test")\nplot(close)'
const SCRIPT_KEY = createHash('sha256').update(SOURCE, 'utf8').digest('hex')
const UNPUBLISHED_KEY = 'c'.repeat(64)

let db: Database
let service: CommunityBestService
let userA = 0
let userB = 0

function runRequest(overrides: Partial<SaveParamRunRequest> = {}): SaveParamRunRequest {
  return {
    runKey: 'cfg@1',
    scriptKey: SCRIPT_KEY,
    scriptTitle: 'Community Best Test',
    runType: 'optimisation',
    symbol: 'BYBIT:BTCUSDT',
    timeframe: '1h',
    scoreKind: 'stern',
    score: 10,
    closedTrades: 50,
    inputs: { len: 14 },
    runAtMs: NOW,
    exchange: 'bybit',
    symbolId: 'BTCUSDT',
    windowFirstBarMs: NOW - 200 * DAY_MS,
    windowLastBarMs: NOW - DAY_MS,
    barCount: 1000,
    netProfitPct: 25,
    maxDrawdownPct: 8,
    ...overrides,
  }
}

beforeAll(async () => {
  db = createDatabase(':memory:')
  await migrateDatabase(db)
  service = new CommunityBestService(db)
  const now = epochSecondsNow()
  const users = db.getRepository(UserEntity)
  const inserted = await users.save([
    users.create({ email: 'a@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
    users.create({ email: 'b@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
  ])
  userA = inserted[0]?.id ?? 0
  userB = inserted[1]?.id ?? 0
  const script = await db.getRepository(ScriptEntity).save({
    userId: userA,
    name: 'Community Best Test',
    kind: null,
    source: SOURCE,
    createdAt: now,
    updatedAt: now,
  })
  await db.getRepository(PublicationEntity).save({
    userId: userA,
    scriptId: script.id,
    title: 'Community Best Test',
    description: 'Published for the Community Best tests.',
    kind: null,
    source: SOURCE,
    symbols: 'BTCUSDT',
    licenceNote: 'MIT',
    originalAuthor: null,
    editorsPick: 0,
    hidden: 0,
    views: 0,
    publishedAt: now,
    updatedAt: now,
  })
})

afterAll(async () => {
  await db.destroy()
})

describe('CommunityBestService title fight', () => {
  it('crowns the first gate-passing run as champion', async () => {
    const outcome = await service.challenge(userA, runRequest())
    expect(outcome).toBe('champion')
    const champion = await service.getChampion(SCRIPT_KEY, 'bybit', 'BTCUSDT', '1h')
    expect(champion?.score).toBe(10)
    expect(champion?.contributorCount).toBe(1)
    expect(champion?.challengeCount).toBe(0)
    expect(champion?.inputs).toEqual({ len: 14 })
  })

  it('lets a challenger win on the champion rescore and archives the old stand', async () => {
    const outcome = await service.challenge(
      userB,
      runRequest({ score: 12, championRescore: 11, inputs: { len: 21 } }),
    )
    expect(outcome).toBe('champion')
    const champion = await service.getChampion(SCRIPT_KEY, 'bybit', 'BTCUSDT', '1h')
    expect(champion?.score).toBe(12)
    expect(champion?.inputs).toEqual({ len: 21 })
    expect(champion?.contributorCount).toBe(2)
    expect(champion?.challengeCount).toBe(0)
    const history = await db.getRepository(CommunityBestHistoryEntity).find()
    expect(history).toHaveLength(1)
    expect(history[0]?.score).toBe(10)
    expect(history[0]?.championRescore).toBe(11)
    const holder = await db
      .getRepository(CommunityBestHolderEntity)
      .findOne({ where: { scriptKey: SCRIPT_KEY, symbolId: 'BTCUSDT' } })
    expect(holder?.userId).toBe(userB)
  })

  it('counts a lost fight as a survived challenge and keeps the champion', async () => {
    const outcome = await service.challenge(
      userA,
      runRequest({ score: 9, championRescore: 13, inputs: { len: 9 } }),
    )
    expect(outcome).toBe('challenged')
    const champion = await service.getChampion(SCRIPT_KEY, 'bybit', 'BTCUSDT', '1h')
    expect(champion?.score).toBe(12)
    expect(champion?.challengeCount).toBe(1)
    const history = await db.getRepository(CommunityBestHistoryEntity).find()
    expect(history).toHaveLength(1)
  })

  it('does not count a re-win by the reigning holder as a new contributor', async () => {
    const outcome = await service.challenge(
      userB,
      runRequest({ score: 14, championRescore: 12.5, inputs: { len: 22 } }),
    )
    expect(outcome).toBe('champion')
    const champion = await service.getChampion(SCRIPT_KEY, 'bybit', 'BTCUSDT', '1h')
    expect(champion?.contributorCount).toBe(2)
    expect(champion?.challengeCount).toBe(0)
  })
})

describe('CommunityBestService gates', () => {
  const gatedCases: readonly (readonly [string, Partial<SaveParamRunRequest>])[] = [
    ['too few trades', { closedTrades: 29 }],
    ['too short a window', { windowFirstBarMs: NOW - 100 * DAY_MS }],
    ['too few bars', { barCount: 499 }],
    ['a calmar run', { scoreKind: 'calmar' }],
    ['a null score', { score: null }],
    ['a window ending in the future', { windowLastBarMs: NOW + 2 * DAY_MS }],
    ['a walk-forward run without an oos score', { runType: 'walk-forward', oosScore: null }],
    ['an unknown exchange', { exchange: 'not-an-exchange!' }],
  ]
  for (const [name, overrides] of gatedCases) {
    it(`gates ${name}`, async () => {
      const outcome = await service.challenge(
        userA,
        runRequest({ symbolId: 'GATEDUSDT', ...overrides }),
      )
      expect(outcome).toBe('gated')
      const champion = await service.getChampion(SCRIPT_KEY, 'bybit', 'GATEDUSDT', '1h')
      expect(champion).toBeUndefined()
    })
  }

  it('returns none without the community fields', async () => {
    const outcome = await service.challenge(userA, runRequest({ exchange: undefined }))
    expect(outcome).toBe('none')
  })

  it('returns none for an unpublished script', async () => {
    const outcome = await service.challenge(
      userA,
      runRequest({ scriptKey: UNPUBLISHED_KEY, symbolId: 'PRIVATEUSDT' }),
    )
    expect(outcome).toBe('none')
  })

  it('fights a walk-forward run with its oos score, not its fold score', async () => {
    const crowned = await service.challenge(
      userA,
      runRequest({
        symbolId: 'WFOUSDT',
        runType: 'walk-forward',
        score: 99,
        oosScore: 5,
        inputs: { len: 30 },
      }),
    )
    expect(crowned).toBe('champion')
    // On the fallback comparison (same window, no rescore) the
    // champion defends with its oos score (5), not its fold score
    // (99): a challenger at 4 loses.
    const lost = await service.challenge(
      userB,
      runRequest({ symbolId: 'WFOUSDT', score: 4, inputs: { len: 31 } }),
    )
    expect(lost).toBe('challenged')
    const champion = await service.getChampion(SCRIPT_KEY, 'bybit', 'WFOUSDT', '1h')
    expect(champion?.oosScore).toBe(5)
    expect(champion?.score).toBe(99)
    expect(champion?.challengeCount).toBe(1)
  })
})

describe('CommunityBestService fallback comparison', () => {
  it('compares directly when the windows are compatible', async () => {
    await service.challenge(userA, runRequest({ symbolId: 'FALLUSDT', score: 10 }))
    const outcome = await service.challenge(
      userB,
      runRequest({ symbolId: 'FALLUSDT', score: 11, inputs: { len: 40 } }),
    )
    expect(outcome).toBe('champion')
    const history = await db
      .getRepository(CommunityBestHistoryEntity)
      .find({ where: { symbolId: 'FALLUSDT' } })
    expect(history).toHaveLength(1)
    expect(history[0]?.championRescore).toBeNull()
  })

  it('refuses the title when the windows are not compatible', async () => {
    const before = await service.getChampion(SCRIPT_KEY, 'bybit', 'FALLUSDT', '1h')
    const outcome = await service.challenge(
      userA,
      runRequest({
        symbolId: 'FALLUSDT',
        score: 999,
        windowFirstBarMs: NOW - 500 * DAY_MS,
        windowLastBarMs: NOW - 300 * DAY_MS,
        inputs: { len: 41 },
      }),
    )
    expect(outcome).toBe('challenged')
    const after = await service.getChampion(SCRIPT_KEY, 'bybit', 'FALLUSDT', '1h')
    expect(after?.score).toBe(before?.score)
    // No fight happened, so the survived-challenge count did not move.
    expect(after?.challengeCount).toBe(before?.challengeCount)
  })
})

describe('CommunityBestService expiry and opt-out', () => {
  it('does not serve a champion whose window ended over 180 days ago', async () => {
    const outcome = await service.challenge(
      userA,
      runRequest({
        symbolId: 'OLDUSDT',
        windowFirstBarMs: NOW - 400 * DAY_MS,
        windowLastBarMs: NOW - 200 * DAY_MS,
      }),
    )
    expect(outcome).toBe('champion')
    const champion = await service.getChampion(SCRIPT_KEY, 'bybit', 'OLDUSDT', '1h')
    expect(champion).toBeUndefined()
  })

  it('returns none for an opted-out account', async () => {
    await db.getRepository(UserEntity).update({ id: userB }, { communityBestOptOut: 1 })
    const outcome = await service.challenge(userB, runRequest({ symbolId: 'OPTUSDT' }))
    expect(outcome).toBe('none')
    await db.getRepository(UserEntity).update({ id: userB }, { communityBestOptOut: 0 })
  })

  it('withdraws held titles on opt-out, with a history note', async () => {
    await service.challenge(userB, runRequest({ symbolId: 'HELDUSDT', score: 20 }))
    const held = await service.getChampion(SCRIPT_KEY, 'bybit', 'HELDUSDT', '1h')
    expect(held).toBeDefined()
    await service.withdrawForUser(userB)
    const after = await service.getChampion(SCRIPT_KEY, 'bybit', 'HELDUSDT', '1h')
    expect(after).toBeUndefined()
    const history = await db
      .getRepository(CommunityBestHistoryEntity)
      .find({ where: { symbolId: 'HELDUSDT' } })
    expect(history).toHaveLength(1)
    expect(history[0]?.score).toBe(20)
    expect(history[0]?.championRescore).toBeNull()
    const holders = await db
      .getRepository(CommunityBestHolderEntity)
      .find({ where: { userId: userB } })
    expect(holders).toHaveLength(0)
  })
})
