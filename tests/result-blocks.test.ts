import { beforeAll, describe, expect, it } from 'vitest'

import {
  computeCostFragility,
  computeOutlierStats,
  computeRunSpan,
  resolveGateVariants,
} from '../packages/shared/src/result-blocks.js'
import {
  pushResultRequestSchema,
  resultSummaryViewSchema,
  type PushResultRequest,
  type ResultTrade,
} from '../packages/shared/src/results.js'
import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { ResultService } from '../apps/server/src/mcp/result-service.js'

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000

function trade(rMultiple: number | undefined, holdMs = 2 * HOUR_MS, startMs = 0): ResultTrade {
  return {
    symbolId: 'BTCUSDT',
    direction: 'long',
    entryTimeMs: startMs,
    exitTimeMs: startMs + holdMs,
    entryPrice: 100,
    exitPrice: 101,
    ...(rMultiple === undefined ? {} : { rMultiple }),
  }
}

function tradesOf(rMultiples: readonly number[]): ResultTrade[] {
  return rMultiples.map((r) => trade(r))
}

describe('computeOutlierStats', () => {
  it('computes the block from the trade list when no metrics were supplied', () => {
    const stats = computeOutlierStats({}, tradesOf([1, 1, 1, 1, 1, 1, 1, 1, -0.5, -0.5]))
    expect(stats.avgR).toBeCloseTo(0.7)
    expect(stats.avgRExTop5).toBeCloseTo(0.4)
    expect(stats.avgRExBest).toBeCloseTo(6 / 9)
    expect(stats.medianR).toBeCloseTo(1)
    expect(stats.top5SharePct).toBeCloseTo((5 / 7) * 100)
    expect(stats.outlierCarried).toBe(false)
  })

  it('flags a book whose positive headline rests on its five best trades', () => {
    const stats = computeOutlierStats({}, tradesOf([12, 2, 2, 2, 2, -3, -3, -3, -3, -3]))
    expect(stats.avgR).toBeCloseTo(0.5)
    expect(stats.avgRExTop5).toBeCloseTo(-3)
    expect(stats.top5SharePct).toBeCloseTo(400)
    expect(stats.outlierCarried).toBe(true)
  })

  it('prefers supplied metrics over recomputation', () => {
    const stats = computeOutlierStats(
      { avgR: 0.9, avgRExTop5: 0.3, medianR: 0.1 },
      tradesOf([12, 2, 2, 2, 2, -3, -3, -3, -3, -3]),
    )
    expect(stats.avgR).toBe(0.9)
    expect(stats.avgRExTop5).toBe(0.3)
    expect(stats.medianR).toBe(0.1)
    expect(stats.outlierCarried).toBe(false)
  })

  it('leaves the ex-top-5 mean undefined when five or fewer trades carry R', () => {
    const stats = computeOutlierStats({}, tradesOf([2, 1, -0.5]))
    expect(stats.avgRExTop5).toBeUndefined()
    expect(stats.outlierCarried).toBe(false)
  })

  it('returns undefined fields when neither metrics nor R values exist', () => {
    const stats = computeOutlierStats({}, [trade(undefined), trade(undefined)])
    expect(stats.avgR).toBeUndefined()
    expect(stats.avgRExTop5).toBeUndefined()
    expect(stats.avgRExBest).toBeUndefined()
    expect(stats.medianR).toBeUndefined()
    expect(stats.top5SharePct).toBeUndefined()
    expect(stats.outlierCarried).toBe(false)
  })
})

describe('computeCostFragility', () => {
  it('flags a positive book whose sign flips at 2x costs', () => {
    const fragility = computeCostFragility(
      { avgR: 0.12, totalCostSharePct: 62, netAvgRAt2xCosts: -0.03 },
      tradesOf([0.12]),
      '4h',
    )
    expect(fragility.totalCostSharePct).toBe(62)
    expect(fragility.netAvgRAt2xCosts).toBe(-0.03)
    expect(fragility.costFragile).toBe(true)
  })

  it('does not flag a book that stays positive at 2x costs', () => {
    const fragility = computeCostFragility(
      { avgR: 0.12, netAvgRAt2xCosts: 0.04 },
      tradesOf([0.12]),
      '4h',
    )
    expect(fragility.costFragile).toBe(false)
  })

  it('derives the median hold in bars from the trade list', () => {
    const fragility = computeCostFragility(
      {},
      [trade(1, 2 * HOUR_MS), trade(1, 4 * HOUR_MS), trade(1, 3 * HOUR_MS)],
      '1h',
    )
    expect(fragility.medianHoldBars).toBeCloseTo(3)
  })

  it('leaves cost figures not supplied when the package carries none', () => {
    const fragility = computeCostFragility({}, [trade(1)], '7m')
    expect(fragility.medianHoldBars).toBeUndefined()
    expect(fragility.totalCostSharePct).toBeUndefined()
    expect(fragility.netAvgRAt2xCosts).toBeUndefined()
    expect(fragility.costFragile).toBe(false)
  })
})

describe('computeRunSpan', () => {
  it('spans the trades and derives trades per month', () => {
    const span = computeRunSpan([trade(1, DAY_MS, 0), trade(-1, DAY_MS, 30 * DAY_MS)], [])
    expect(span.startMs).toBe(0)
    expect(span.endMs).toBe(31 * DAY_MS)
    expect(span.tradesPerMonth).toBeCloseTo(2 / (31 / 30.4375), 3)
  })

  it('reports no rate for a single trade', () => {
    const span = computeRunSpan([trade(1, DAY_MS, 5 * DAY_MS)], [])
    expect(span.startMs).toBe(5 * DAY_MS)
    expect(span.tradesPerMonth).toBeUndefined()
  })
})

describe('resolveGateVariants', () => {
  it('returns the variants when at least one was supplied', () => {
    const variants = resolveGateVariants({
      gateVariants: { ungated: { avgR: 0.1, totalR: 5, trades: 50 }, bothGated: { avgR: 0.2 } },
    })
    expect(variants?.ungated?.avgR).toBe(0.1)
    expect(variants?.bothGated?.avgR).toBe(0.2)
    expect(variants?.foldGated).toBeUndefined()
  })

  it('treats an empty variants object as not supplied', () => {
    expect(resolveGateVariants({ gateVariants: {} })).toBeUndefined()
    expect(resolveGateVariants({})).toBeUndefined()
  })
})

const BASE_PACKAGE: PushResultRequest = {
  title: 'QQE defaults 4h',
  strategyName: 'kivanc_qqe',
  symbolId: 'BTCUSDT',
  source: 'bybit',
  timeframe: '4h',
  fidelityLabel: 'faithful',
  fillModel: 'close-cross',
  runKind: 'backtest',
  parameters: {},
  metrics: { trades: 2, avgR: 0.42, totalR: 0.84 },
  equityUnit: 'R',
  equityCurve: [],
  trades: [],
}

describe('result schema additions', () => {
  it('accepts a package without the new optional fields', () => {
    expect(pushResultRequestSchema.safeParse(BASE_PACKAGE).success).toBe(true)
  })

  it('accepts universe, gate variants and avg R ex best trade', () => {
    const parsed = pushResultRequestSchema.safeParse({
      ...BASE_PACKAGE,
      universe: 'PIT-50',
      metrics: {
        ...BASE_PACKAGE.metrics,
        avgRExBest: 0.31,
        gateVariants: { ungated: { avgR: 0.42, totalR: 0.84, trades: 2 } },
      },
    })
    expect(parsed.success).toBe(true)
  })

  it('accepts a summary whose universe is null', () => {
    const parsed = resultSummaryViewSchema.safeParse({
      id: '1',
      title: 'QQE defaults 4h',
      strategyName: 'kivanc_qqe',
      symbolId: 'BTCUSDT',
      source: 'bybit',
      timeframe: '4h',
      fidelityLabel: 'faithful',
      fillModel: 'close-cross',
      universe: null,
      runKind: 'backtest',
      metrics: {},
      tradeCount: 0,
      createdAt: '1798000000',
    })
    expect(parsed.success).toBe(true)
  })
})

describe('ResultService universe round-trip', () => {
  let db: Database
  let results: ResultService
  let userId = 0

  beforeAll(async () => {
    db = createDatabase(':memory:')
    await migrateDatabase(db)
    results = new ResultService(db)
    const now = epochSecondsNow()
    const users = db.getRepository(UserEntity)
    const inserted = await users.save([
      users.create({ email: 'a@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
    ])
    userId = inserted[0]?.id ?? 0
  })

  it('stores the universe and returns it on the summary', async () => {
    const created = await results.create(userId, { ...BASE_PACKAGE, universe: 'PIT-50' })
    expect(created.ok).toBe(true)
    if (created.ok) {
      expect(created.value.universe).toBe('PIT-50')
    }
    const page = await results.list(userId, { cursor: undefined, limit: 10 })
    expect(page.items[0]?.universe).toBe('PIT-50')
  })

  it('returns a null universe for a package pushed without one', async () => {
    const created = await results.create(userId, BASE_PACKAGE)
    expect(created.ok).toBe(true)
    if (created.ok) {
      expect(created.value.universe).toBeNull()
    }
  })
})
