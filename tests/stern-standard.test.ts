import { describe, expect, it } from 'vitest'

import { type PineEquityPoint } from '../packages/shared/src/pine-equity-point.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { type PineTradeView } from '../packages/shared/src/pine-trade-view.interface.js'
import { withRunMetrics } from '../packages/shared/src/run-metrics.js'
import {
  computeSternScore,
  computeSternScoreByWindow,
  computeStrategyMetrics,
} from '../packages/shared/src/strategy-metrics-helpers.js'

// The standard-path guard for the 2027-01-02 definition switch:
// DaChart's STERN standard is the window basis, so the score the
// product actually selects by — computeStrategyMetrics, which feeds
// the tester display, the worker-attached metrics, the optimiser
// objective and the walk-forward scoring — must be exactly
// computeSternScoreByWindow over the run's equity curve, and must
// differ from the trade-count arm where the two definitions
// diverge. The divergence case is the critic's pair over the same
// 360-day window: A makes +12.4% in 60 trades with a 0.8% max
// drawdown, B makes +42.4% in 360 trades with a 0.5% max drawdown.
// The count arm crowns A (18.80 vs 16.39, pinned in
// stern-date-variant.test.ts) because it annualises over the trade
// count; the standard must crown B.

const CAPITAL = 10_000
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const START = Date.UTC(2026, 0, 1)

function curveFromDailyReturns(returns: readonly number[]): PineEquityPoint[] {
  const points: PineEquityPoint[] = [{ timeMs: START, equity: CAPITAL }]
  let equity = CAPITAL
  returns.forEach((value, i) => {
    equity *= 1 + value
    points.push({ timeMs: START + i * DAY_MS + 12 * HOUR_MS, equity })
  })
  return points
}

function dailyReturnsForTrades(
  windowDays: number,
  exits: readonly { day: number; ret: number }[],
): number[] {
  const daily = Array.from({ length: windowDays }, () => 0)
  for (const exit of exits) {
    daily[exit.day] = exit.ret
  }
  return daily
}

function trade(pnl: number, entryMs: number, exitMs: number): PineTradeView {
  return {
    id: `t-${entryMs}`,
    direction: 'long',
    entryTimeMs: entryMs,
    entryPrice: 100,
    exitTimeMs: exitMs,
    exitPrice: 100,
    qty: 1,
    pnl,
  }
}

function runResult(trades: readonly PineTradeView[], equity: readonly PineEquityPoint[]): PineRunResult {
  return {
    protocolVersion: 1,
    meta: { kind: 'strategy', title: 'Fixture', overlay: true },
    inputs: [],
    properties: [],
    series: [],
    fills: [],
    drawings: [],
    drawingsTotal: 0,
    drawingsCapped: false,
    tables: [],
    trades,
    openPosition: undefined,
    summary: undefined,
    equity,
    errors: [],
    warnings: [],
    logs: [],
    logsTotal: 0,
    logsCapped: false,
    barsProcessed: 0,
    elapsedMs: 0,
  }
}

// A: 60 trades, exits every 6 days, PnLs alternating +120/−80 on
// the fixed 10,000 capital (the stream the count arm reads); the
// curve carries the same exits as daily returns (+1.2%/−0.8%),
// which is the stream the window arm reads.
const aTrades = Array.from({ length: 60 }, (_, k) =>
  trade(
    k % 2 === 0 ? 120 : -80,
    START + 6 * k * DAY_MS,
    START + (6 * k + 5) * DAY_MS + HOUR_MS,
  ),
)
const aCurve = curveFromDailyReturns(
  dailyReturnsForTrades(
    360,
    Array.from({ length: 60 }, (_, k) => ({
      day: 6 * k + 5,
      ret: k % 2 === 0 ? 0.012 : -0.008,
    })),
  ),
)

// B: 360 trades, one exit per day, PnLs alternating +70/−50; the
// curve carries +0.7%/−0.5% daily.
const bTrades = Array.from({ length: 360 }, (_, k) =>
  trade(k % 2 === 0 ? 70 : -50, START + k * DAY_MS, START + k * DAY_MS + HOUR_MS),
)
const bCurve = curveFromDailyReturns(
  dailyReturnsForTrades(
    360,
    Array.from({ length: 360 }, (_, k) => ({
      day: k,
      ret: k % 2 === 0 ? 0.007 : -0.005,
    })),
  ),
)

describe('the STERN standard path (window basis since 2027-01-02)', () => {
  it('reports exactly the window reading of the run equity curve as the metrics STERN', () => {
    expect(computeStrategyMetrics(runResult(aTrades, aCurve)).sternScore).toBe(
      computeSternScoreByWindow(aCurve),
    )
    expect(computeStrategyMetrics(runResult(bTrades, bCurve)).sternScore).toBe(
      computeSternScoreByWindow(bCurve),
    )
    expect(computeStrategyMetrics(runResult(aTrades, aCurve)).sternScore).toBeCloseTo(10.47, 1)
    expect(computeStrategyMetrics(runResult(bTrades, bCurve)).sternScore).toBeCloseTo(16.4, 1)
  })

  it('attaches the same window reading through the worker metrics path', () => {
    const request: PineRunRequest = {
      protocolVersion: 1,
      source: '//@version=5\nstrategy("x")',
      symbol: 'BTCUSDT',
      timeframe: 'D',
      candles: [],
      inputs: {},
      lean: true,
      metricsTimeframe: '1d',
    }
    const attached = withRunMetrics(request, runResult(bTrades, bCurve))
    expect(attached.metrics?.sternScore).toBe(computeSternScoreByWindow(bCurve))
  })

  it('crowns B on the critic pair, where the count arm crowns A', () => {
    const standardA = computeStrategyMetrics(runResult(aTrades, aCurve)).sternScore
    const standardB = computeStrategyMetrics(runResult(bTrades, bCurve)).sternScore
    expect(standardB).toBeGreaterThan(standardA)

    const countA = computeSternScore(
      aTrades.map((entry) => entry.pnl),
      CAPITAL,
    )
    const countB = computeSternScore(
      bTrades.map((entry) => entry.pnl),
      CAPITAL,
    )
    expect(countA).toBeGreaterThan(countB)
    expect(standardA).not.toBeCloseTo(countA, 1)
  })

  it('scores a run with no usable window as 0, never as a count-basis fallback', () => {
    // One day of equity: the window arm is unscored, and the
    // standard must say so even though the trades alone would
    // carry a count-basis score.
    const oneDay = curveFromDailyReturns([0.01])
    const metrics = computeStrategyMetrics(runResult(bTrades.slice(0, 2), oneDay))
    expect(metrics.sternScore).toBe(0)
    expect(
      computeSternScore(
        bTrades.slice(0, 2).map((entry) => entry.pnl),
        CAPITAL,
      ),
    ).not.toBe(0)
  })
})
