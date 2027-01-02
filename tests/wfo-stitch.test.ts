import { describe, expect, it } from 'vitest'

import type { StrategyMetrics } from '../packages/shared/src/strategy-metrics.interface.js'
import { stitchFolds, toMetricsSummary } from '../packages/shared/src/wfo.js'

describe('stitchFolds', () => {
  it('chains fold returns onto the initial capital', () => {
    const stitched = stitchFolds(
      [
        {
          kind: 'measured',
          equity: [
            { timeMs: 0, equity: 10_000 },
            { timeMs: 1, equity: 11_000 },
          ],
          startMs: 0,
          endExclusiveMs: 2,
          barTimes: [0, 1],
        },
        {
          kind: 'measured',
          equity: [
            { timeMs: 1, equity: 11_000 },
            { timeMs: 2, equity: 12_100 },
          ],
          startMs: 2,
          endExclusiveMs: 3,
          barTimes: [2],
        },
      ],
      10_000,
    )
    // Fold 1: +10% chained from capital. Fold 2's window starts at
    // its t=2 point; the base is the run's own pre-window level, so
    // the stitched level takes fold 2's first-bar return only.
    expect(stitched.map((point) => point.timeMs)).toEqual([0, 1, 2])
    expect(stitched[0]?.equity).toBeCloseTo(10_000)
    expect(stitched[1]?.equity).toBeCloseTo(11_000)
    expect(stitched[2]?.equity).toBeCloseTo(12_100)
  })

  it("uses the run's pre-window equity as the ratio base", () => {
    const stitched = stitchFolds(
      [
        {
          kind: 'measured',
          equity: [
            { timeMs: 0, equity: 9_000 },
            { timeMs: 1, equity: 9_900 },
          ],
          startMs: 1,
          endExclusiveMs: 2,
          barTimes: [1],
        },
      ],
      10_000,
    )
    expect(stitched).toEqual([{ timeMs: 1, equity: 11_000 }])
  })

  it('holds the level across flat segments (gate-blocked folds)', () => {
    const stitched = stitchFolds(
      [
        {
          kind: 'measured',
          equity: [{ timeMs: 0, equity: 10_500 }],
          startMs: 0,
          endExclusiveMs: 1,
          barTimes: [0],
        },
        { kind: 'flat', barTimes: [1, 2] },
      ],
      10_000,
    )
    expect(stitched).toEqual([
      { timeMs: 0, equity: 10_500 },
      { timeMs: 1, equity: 10_500 },
      { timeMs: 2, equity: 10_500 },
    ])
  })

  it('falls back to bar times when a measured slice is empty', () => {
    const stitched = stitchFolds(
      [
        {
          kind: 'measured',
          equity: [{ timeMs: 0, equity: 10_000 }],
          startMs: 5,
          endExclusiveMs: 9,
          barTimes: [5, 6],
        },
      ],
      10_000,
    )
    expect(stitched).toEqual([
      { timeMs: 5, equity: 10_000 },
      { timeMs: 6, equity: 10_000 },
    ])
  })
})

describe('toMetricsSummary', () => {
  it('maps undefined metrics to null (records are JSON)', () => {
    const metrics: StrategyMetrics = {
      netProfit: 12.5,
      netProfitPct: undefined,
      grossProfit: 20,
      grossLoss: -7.5,
      profitFactor: undefined,
      maxDrawdown: undefined,
      maxDrawdownPct: undefined,
      totalTrades: 3,
      percentProfitable: undefined,
      winningTrades: 2,
      losingTrades: 1,
      avgTrade: undefined,
      avgWinningTrade: undefined,
      avgLosingTrade: undefined,
      largestWinningTrade: undefined,
      largestLosingTrade: undefined,
      avgBarsInTrade: undefined,
      sharpeRatio: undefined,
      sortinoRatio: undefined,
      ratiosAnnualised: false,
      calmarRatio: undefined,
      sternScore: 1.25,
      buyAndHoldReturnPct: undefined,
    }
    const summary = toMetricsSummary(metrics)
    expect(summary.netProfit).toBe(12.5)
    expect(summary.closedTrades).toBe(3)
    expect(summary.stern).toBe(1.25)
    expect(summary.netProfitPct).toBeNull()
    expect(summary.profitFactor).toBeNull()
    expect(summary.calmar).toBeNull()
  })
})
