// Two users throughout, to prove per-user isolation: an API token, a
// result package or a series plot is never visible to another account,
// and a revoked token stops authenticating immediately.

import { beforeAll, describe, expect, it } from 'vitest'

import {
  pushResultRequestSchema,
  pushSeriesRequestSchema,
  type PushResultRequest,
} from '../packages/shared/src/results.js'
import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { ApiTokenService } from '../apps/server/src/mcp/api-token-service.js'
import { PendingViewService } from '../apps/server/src/mcp/pending-view-service.js'
import { ResultService } from '../apps/server/src/mcp/result-service.js'
import { SeriesPlotService } from '../apps/server/src/mcp/series-plot-service.js'
import { type PageRequest } from '../apps/server/src/workspace/page-request.interface.js'

const FIRST_PAGE: PageRequest = { cursor: undefined, limit: 50 }

const SAMPLE_PACKAGE: PushResultRequest = {
  title: 'QQE defaults 4h',
  strategyName: 'kivanc_qqe',
  symbolId: 'BTCUSDT',
  source: 'bybit',
  timeframe: '4h',
  fidelityLabel: 'faithful',
  fillModel: 'close-cross',
  runKind: 'backtest',
  parameters: { length: 14, targetR: 2.1 },
  metrics: { trades: 2, avgR: 0.42, totalR: 0.84 },
  equityUnit: 'R',
  equityCurve: [
    { timeMs: 1_700_000_000_000, value: 0 },
    { timeMs: 1_700_014_400_000, value: 0.84 },
  ],
  trades: [
    {
      symbolId: 'BTCUSDT',
      direction: 'long',
      entryTimeMs: 1_700_000_000_000,
      exitTimeMs: 1_700_014_400_000,
      entryPrice: 40_000,
      exitPrice: 40_840,
      rMultiple: 0.84,
      pnlCents: 12_300,
    },
  ],
}

let db: Database
let tokens: ApiTokenService
let results: ResultService
let plots: SeriesPlotService
let views: PendingViewService
let userA = 0
let userB = 0

beforeAll(async () => {
  db = createDatabase(':memory:')
  await migrateDatabase(db)
  tokens = new ApiTokenService(db)
  results = new ResultService(db)
  plots = new SeriesPlotService(db)
  views = new PendingViewService(db)
  const now = epochSecondsNow()
  const users = db.getRepository(UserEntity)
  const inserted = await users.save([
    users.create({ email: 'a@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
    users.create({ email: 'b@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
  ])
  userA = inserted[0]?.id ?? 0
  userB = inserted[1]?.id ?? 0
})

describe('result package schema', () => {
  it('rejects a package without the fidelity label or the fill model', () => {
    const withoutFidelity: Record<string, unknown> = { ...SAMPLE_PACKAGE }
    delete withoutFidelity['fidelityLabel']
    expect(pushResultRequestSchema.safeParse(withoutFidelity).success).toBe(false)
    const withoutFill: Record<string, unknown> = { ...SAMPLE_PACKAGE }
    delete withoutFill['fillModel']
    expect(pushResultRequestSchema.safeParse(withoutFill).success).toBe(false)
    expect(pushResultRequestSchema.safeParse(SAMPLE_PACKAGE).success).toBe(true)
  })

  it('rejects a series plot with no lines, bands or markers', () => {
    const parsed = pushSeriesRequestSchema.safeParse({
      title: 'Empty',
      symbolId: 'BTCUSDT',
      source: 'bybit',
      timeframe: '4h',
    })
    expect(parsed.success).toBe(false)
  })
})

describe('ApiTokenService', () => {
  it('creates a token that authenticates its owner until revoked', async () => {
    const created = await tokens.create(userA, 'MCP walk')
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    expect(created.value.token.startsWith('dct_')).toBe(true)
    // The stored record never carries the plaintext or anything derived
    // from it besides the id and timestamps.
    const listed = await tokens.list(userA)
    expect(listed).toHaveLength(1)
    expect(JSON.stringify(listed)).not.toContain(created.value.token)

    expect(await tokens.authenticate(created.value.token)).toBe(userA)
    expect(await tokens.authenticate('dct_unknown')).toBeUndefined()

    const revoked = await tokens.revoke(userA, Number(created.value.id))
    expect(revoked.ok).toBe(true)
    expect(await tokens.authenticate(created.value.token)).toBeUndefined()

    const foreign = await tokens.revoke(userB, Number(created.value.id))
    expect(foreign.ok).toBe(false)
  })
})

describe('ResultService', () => {
  it('stores a full package and reads it back per owner only', async () => {
    const created = await results.create(userA, SAMPLE_PACKAGE)
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const id = created.value.id
    expect(created.value.trades).toHaveLength(1)
    expect(created.value.equityCurve).toHaveLength(2)
    expect(created.value.parameters).toEqual({ length: 14, targetR: 2.1 })
    expect(created.value.fidelityLabel).toBe('faithful')
    expect(created.value.fillModel).toBe('close-cross')

    const listA = await results.list(userA, FIRST_PAGE)
    expect(listA.items).toHaveLength(1)
    expect(listA.items[0]?.tradeCount).toBe(1)
    // Summaries carry no trades: the list stays light however big a run is.
    expect(listA.items[0]).not.toHaveProperty('trades')
    expect(await results.list(userB, FIRST_PAGE)).toEqual({ items: [], nextCursor: null })

    const foreign = await results.get(userB, Number(id))
    expect(foreign.ok).toBe(false)

    const foreignRemove = await results.remove(userB, Number(id))
    expect(foreignRemove.ok).toBe(false)
    const removed = await results.remove(userA, Number(id))
    expect(removed.ok).toBe(true)
    const gone = await results.get(userA, Number(id))
    expect(gone.ok).toBe(false)
  })
})

describe('SeriesPlotService', () => {
  it('attaches a plot to an owned result and refuses a foreign one', async () => {
    const created = await results.create(userA, SAMPLE_PACKAGE)
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const resultId = created.value.id

    const plot = await plots.create(userA, {
      title: 'QQE line',
      symbolId: 'BTCUSDT',
      source: 'bybit',
      timeframe: '4h',
      placement: 'panel',
      resultId,
      lines: [
        {
          name: 'qqe',
          points: [
            { timeMs: 1_700_000_000_000, value: 55.1 },
            { timeMs: 1_700_014_400_000, value: null },
          ],
        },
      ],
      bands: [],
      markers: [],
    })
    expect(plot.ok).toBe(true)
    if (plot.ok) {
      expect(plot.value.resultId).toBe(resultId)
      expect(plot.value.lines[0]?.points[1]?.value).toBeNull()
    }

    const foreign = await plots.create(userB, {
      title: 'Foreign attach',
      symbolId: 'BTCUSDT',
      source: 'bybit',
      timeframe: '4h',
      placement: 'overlay',
      resultId,
      lines: [{ name: 'x', points: [{ timeMs: 1, value: 1 }] }],
      bands: [],
      markers: [],
    })
    expect(foreign.ok).toBe(false)
    if (!foreign.ok) {
      expect(foreign.error.status).toBe(404)
    }

    const forResult = await plots.list(userA, FIRST_PAGE, Number(resultId))
    expect(forResult.items).toHaveLength(1)
    expect(await plots.list(userB, FIRST_PAGE, undefined)).toEqual({
      items: [],
      nextCursor: null,
    })

    await results.remove(userA, Number(resultId))
  })
})

describe('PendingViewService', () => {
  it('returns the newest unconsumed intent and consumes it once', async () => {
    expect(await views.latest(userA)).toBeUndefined()
    const first = await views.set(userA, {
      symbolId: 'ETHUSDT',
      source: 'bybit',
      timeframe: '1h',
    })
    const second = await views.set(userA, {
      symbolId: 'SOLUSDT',
      source: 'bybit',
      timeframe: '4h',
    })
    expect(first.ok && second.ok).toBe(true)
    const latest = await views.latest(userA)
    expect(latest?.symbolId).toBe('SOLUSDT')
    if (!second.ok) {
      return
    }
    const consumed = await views.consume(userA, Number(second.value.id))
    expect(consumed.ok).toBe(true)
    const after = await views.latest(userA)
    expect(after?.symbolId).toBe('ETHUSDT')
    const foreign = await views.consume(userB, Number(after?.id ?? '0'))
    expect(foreign.ok).toBe(false)
  })
})
