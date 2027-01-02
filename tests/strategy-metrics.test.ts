import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { type PineSummaryView } from '../packages/shared/src/pine-summary-view.interface.js'
import { type PineTradeView } from '../packages/shared/src/pine-trade-view.interface.js'
import {
  computeSternScore,
  computeSternScoreByWindow,
  computeStrategyMetrics,
} from '../packages/shared/src/strategy-metrics-helpers.js'
import { sternTradeFactor } from '../packages/shared/src/stern-trade-factor.js'

function trade(pnl: number, entryBar?: number, exitBar?: number): PineTradeView {
  return {
    id: `t-${entryBar ?? 0}`,
    direction: 'long',
    entryTimeMs: 0,
    entryPrice: 100,
    exitTimeMs: 0,
    exitPrice: 100,
    qty: 1,
    pnl,
    ...(entryBar === undefined ? {} : { entryBarIndex: entryBar }),
    ...(exitBar === undefined ? {} : { exitBarIndex: exitBar }),
  }
}

function result(
  trades: readonly PineTradeView[],
  equity: readonly number[] = [],
  summary?: PineSummaryView,
): PineRunResult {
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
    summary,
    equity: equity.map((value, index) => ({ timeMs: index * 3_600_000, equity: value })),
    errors: [],
    warnings: [],
    logs: [],
    logsTotal: 0,
    logsCapped: false,
    barsProcessed: equity.length,
    elapsedMs: 0,
  }
}

function candle(close: number): PineCandle {
  return { time: 0, open: close, high: close, low: close, close, volume: 1 }
}

// P&L +100, +50, -30, -20, 0 over bar spans 10, 6, 4, 10, 3.
const MIXED = [
  trade(100, 0, 10),
  trade(50, 20, 26),
  trade(-30, 30, 34),
  trade(-20, 40, 50),
  trade(0, 60, 63),
]

describe('computeStrategyMetrics', () => {
  it('splits gross profit and loss and derives the trade averages', () => {
    const metrics = computeStrategyMetrics(result(MIXED))
    expect(metrics.netProfit).toBe(100)
    expect(metrics.grossProfit).toBe(150)
    expect(metrics.grossLoss).toBe(-50)
    expect(metrics.profitFactor).toBeCloseTo(3)
    expect(metrics.totalTrades).toBe(5)
    expect(metrics.winningTrades).toBe(2)
    expect(metrics.losingTrades).toBe(2)
    expect(metrics.percentProfitable).toBeCloseTo(40)
    expect(metrics.avgTrade).toBeCloseTo(20)
    expect(metrics.avgWinningTrade).toBeCloseTo(75)
    expect(metrics.avgLosingTrade).toBeCloseTo(-25)
    expect(metrics.largestWinningTrade).toBe(100)
    expect(metrics.largestLosingTrade).toBe(-30)
    expect(metrics.avgBarsInTrade).toBeCloseTo(33 / 5)
  })

  it("never surfaces the engine's non-finite profit factor for a run without losers", () => {
    const winners = [trade(100, 0, 10), trade(50, 20, 26)]
    const summary = { profitFactor: Number.NaN } as PineSummaryView
    expect(computeStrategyMetrics(result(winners, [], summary)).profitFactor).toBeUndefined()
    const infinite = { profitFactor: Number.POSITIVE_INFINITY } as PineSummaryView
    expect(computeStrategyMetrics(result(winners, [], infinite)).profitFactor).toBeUndefined()
    expect(computeStrategyMetrics(result(winners)).profitFactor).toBeUndefined()
  })

  it("falls back to the trade list when the engine's profit factor is not finite", () => {
    const summary = { profitFactor: Number.NaN } as PineSummaryView
    expect(computeStrategyMetrics(result(MIXED, [], summary)).profitFactor).toBeCloseTo(3)
  })

  it('derives max drawdown and net profit % from the equity curve', () => {
    const metrics = computeStrategyMetrics(result(MIXED, [1000, 1100, 990, 1089]))
    expect(metrics.maxDrawdown).toBeCloseTo(110)
    expect(metrics.maxDrawdownPct).toBeCloseTo(10)
    expect(metrics.netProfitPct).toBeCloseTo(10)
  })

  it('computes per-bar Sharpe from the equity returns when no timeframe is known', () => {
    const metrics = computeStrategyMetrics(result([], [1000, 1100, 990, 1089]))
    // Returns 0.1, -0.1, 0.1: mean 1/30, sample std 1/sqrt(75).
    expect(metrics.sharpeRatio).toBeCloseTo(Math.sqrt(75) / 30)
    expect(metrics.ratiosAnnualised).toBe(false)
    // A single losing return has no downside dispersion to divide by.
    expect(metrics.sortinoRatio).toBeUndefined()
  })

  it("annualises the ratios with the timeframe's bars per year", () => {
    const metrics = computeStrategyMetrics(result([], [1000, 1100, 990, 1089]), {
      timeframe: '1d',
    })
    expect(metrics.sharpeRatio).toBeCloseTo((Math.sqrt(75) / 30) * Math.sqrt(365.25))
    expect(metrics.ratiosAnnualised).toBe(true)
  })

  it('computes Sortino from the dispersion of the losing returns only', () => {
    // Returns -0.1, -0.3, +0.5: mean 1/30, downside std sqrt(0.02).
    const metrics = computeStrategyMetrics(result([], [100, 90, 63, 94.5]))
    expect(metrics.sortinoRatio).toBeCloseTo(1 / 30 / Math.sqrt(0.02))
    const returns = [-0.1, -0.3, 0.5]
    const centre = 0.1 / 3
    const variance = returns.reduce((total, r) => total + (r - centre) ** 2, 0) / 2
    expect(metrics.sharpeRatio).toBeCloseTo(centre / Math.sqrt(variance))
  })

  it('lets the engine summary win over recomputation', () => {
    const metrics = computeStrategyMetrics(
      result(MIXED, [1000, 1100, 990, 1089], {
        netProfit: 999,
        closedTrades: 7,
        winRate: 55,
        profitFactor: 9,
        maxDrawdown: 42,
        percentProfitable: 57,
      }),
    )
    expect(metrics.netProfit).toBe(999)
    expect(metrics.totalTrades).toBe(7)
    expect(metrics.profitFactor).toBe(9)
    expect(metrics.maxDrawdown).toBe(42)
    expect(metrics.percentProfitable).toBe(57)
    expect(metrics.avgTrade).toBeCloseTo(999 / 7)
    expect(metrics.netProfitPct).toBeCloseTo(99.9)
    // The drawdown % has no supplied counterpart, so the curve fills it.
    expect(metrics.maxDrawdownPct).toBeCloseTo(10)
  })

  it("computes Buy & Hold from the first and last closes of the run's bars", () => {
    const metrics = computeStrategyMetrics(result(MIXED), {
      candles: [candle(100), candle(110), candle(125)],
    })
    expect(metrics.buyAndHoldReturnPct).toBeCloseTo(25)
  })

  it('reports honest absences for an empty run', () => {
    const metrics = computeStrategyMetrics(result([]))
    expect(metrics.netProfit).toBe(0)
    expect(metrics.grossProfit).toBe(0)
    expect(metrics.grossLoss).toBe(0)
    expect(metrics.profitFactor).toBeUndefined()
    expect(metrics.maxDrawdown).toBeUndefined()
    expect(metrics.maxDrawdownPct).toBeUndefined()
    expect(metrics.netProfitPct).toBeUndefined()
    expect(metrics.totalTrades).toBe(0)
    expect(metrics.percentProfitable).toBeUndefined()
    expect(metrics.avgTrade).toBeUndefined()
    expect(metrics.avgWinningTrade).toBeUndefined()
    expect(metrics.avgLosingTrade).toBeUndefined()
    expect(metrics.largestWinningTrade).toBeUndefined()
    expect(metrics.largestLosingTrade).toBeUndefined()
    expect(metrics.avgBarsInTrade).toBeUndefined()
    expect(metrics.sharpeRatio).toBeUndefined()
    expect(metrics.sortinoRatio).toBeUndefined()
    expect(metrics.buyAndHoldReturnPct).toBeUndefined()
    expect(metrics.calmarRatio).toBeUndefined()
    // STERN's unscoreable value is 0 by the score's own definition,
    // not an absence.
    expect(metrics.sternScore).toBe(0)
  })

  it('handles a single winning trade without inventing the missing sides', () => {
    const metrics = computeStrategyMetrics(result([trade(10)]))
    expect(metrics.netProfit).toBe(10)
    expect(metrics.winningTrades).toBe(1)
    expect(metrics.losingTrades).toBe(0)
    expect(metrics.percentProfitable).toBe(100)
    expect(metrics.avgWinningTrade).toBe(10)
    expect(metrics.avgLosingTrade).toBeUndefined()
    expect(metrics.largestWinningTrade).toBe(10)
    expect(metrics.largestLosingTrade).toBeUndefined()
    // No losing P&L means no finite profit factor, not a fabricated one.
    expect(metrics.profitFactor).toBeUndefined()
    // The trade carries no bar indices, so no bar average exists.
    expect(metrics.avgBarsInTrade).toBeUndefined()
  })

  it('computes Calmar as annualised growth over the span, divided by the drawdown', () => {
    // One year, +20% net, worst peak-to-trough drop 10%: CAGR 0.20
    // over a 0.10 drawdown is a Calmar of exactly 2.
    const base = result([], [])
    const spanned: PineRunResult = {
      ...base,
      equity: [
        { timeMs: 0, equity: 1000 },
        { timeMs: 182.5 * 86_400_000, equity: 900 },
        { timeMs: 365 * 86_400_000, equity: 1200 },
      ],
    }
    const metrics = computeStrategyMetrics(spanned)
    expect(metrics.maxDrawdownPct).toBeCloseTo(10)
    expect(metrics.calmarRatio).toBeCloseTo(2)
  })

  it('reports Calmar as unavailable when the curve never drew down', () => {
    const base = result([], [])
    const rising: PineRunResult = {
      ...base,
      equity: [
        { timeMs: 0, equity: 1000 },
        { timeMs: 365 * 86_400_000, equity: 1200 },
      ],
    }
    expect(computeStrategyMetrics(rising).calmarRatio).toBeUndefined()
  })

  it('keeps Calmar negative when the year lost money', () => {
    const base = result([], [])
    const losing: PineRunResult = {
      ...base,
      equity: [
        { timeMs: 0, equity: 1000 },
        { timeMs: 182.5 * 86_400_000, equity: 900 },
        { timeMs: 365 * 86_400_000, equity: 950 },
      ],
    }
    // CAGR -0.05 over a 0.10 drawdown.
    expect(computeStrategyMetrics(losing).calmarRatio).toBeCloseTo(-0.5)
  })

  it('averages bars only over trades that carry both bar indices', () => {
    const metrics = computeStrategyMetrics(result([trade(5, 2, 8), trade(-5), trade(5, 10, 12)]))
    expect(metrics.avgBarsInTrade).toBeCloseTo((6 + 2) / 2)
  })

  it('splits the bar average and the win/loss ratio by outcome', () => {
    const metrics = computeStrategyMetrics(result(MIXED))
    // Winners span 10 and 6 bars, losers 4 and 10; the flat trade
    // counts on neither side.
    expect(metrics.avgBarsInWinningTrades).toBeCloseTo(8)
    expect(metrics.avgBarsInLosingTrades).toBeCloseTo(7)
    // Average win 75 over average loss 25.
    expect(metrics.avgWinLossRatio).toBeCloseTo(3)
  })

  it('splits the trade-based metrics by side', () => {
    const shortWin: PineTradeView = { ...trade(40, 0, 5), id: 's-1', direction: 'short' }
    const shortLoss: PineTradeView = { ...trade(-10, 10, 12), id: 's-2', direction: 'short' }
    const metrics = computeStrategyMetrics(result([...MIXED, shortWin, shortLoss]))
    expect(metrics.long.netProfit).toBe(100)
    expect(metrics.long.totalTrades).toBe(5)
    expect(metrics.long.profitFactor).toBeCloseTo(3)
    expect(metrics.long.avgBarsInTrade).toBeCloseTo(33 / 5)
    expect(metrics.short.netProfit).toBe(30)
    expect(metrics.short.grossProfit).toBe(40)
    expect(metrics.short.grossLoss).toBe(-10)
    expect(metrics.short.profitFactor).toBeCloseTo(4)
    expect(metrics.short.totalTrades).toBe(2)
    expect(metrics.short.percentProfitable).toBeCloseTo(50)
    expect(metrics.short.avgTrade).toBeCloseTo(15)
    expect(metrics.short.avgBarsInTrade).toBeCloseTo(7 / 2)
  })

  it('reports an empty side as zero trades with absent averages', () => {
    const metrics = computeStrategyMetrics(result(MIXED))
    expect(metrics.short.totalTrades).toBe(0)
    expect(metrics.short.netProfit).toBe(0)
    expect(metrics.short.percentProfitable).toBeUndefined()
    expect(metrics.short.avgTrade).toBeUndefined()
    expect(metrics.short.profitFactor).toBeUndefined()
  })

  it('exposes the equity CAGR the Calmar ratio is built from', () => {
    const base = result([], [])
    const spanned: PineRunResult = {
      ...base,
      equity: [
        { timeMs: 0, equity: 1000 },
        { timeMs: 182.5 * 86_400_000, equity: 900 },
        { timeMs: 365 * 86_400_000, equity: 1200 },
      ],
    }
    expect(computeStrategyMetrics(spanned).cagrPct).toBeCloseTo(20)
    // CAGR needs no drawdown: a straight rise over one year is +20%.
    const rising: PineRunResult = {
      ...base,
      equity: [
        { timeMs: 0, equity: 1000 },
        { timeMs: 365 * 86_400_000, equity: 1200 },
      ],
    }
    expect(computeStrategyMetrics(rising).cagrPct).toBeCloseTo(20)
    expect(computeStrategyMetrics(result([])).cagrPct).toBeUndefined()
  })

  it('expresses Buy & Hold in money and nets it against the strategy', () => {
    const metrics = computeStrategyMetrics(result(MIXED, [1000, 1100, 990, 1089]), {
      candles: [candle(100), candle(110), candle(125)],
    })
    expect(metrics.buyAndHoldReturnPct).toBeCloseTo(25)
    // 25% on the 1,000 starting equity.
    expect(metrics.buyAndHoldProfit).toBeCloseTo(250)
    // The strategy made 10% where holding made 25%: -15 points, -150.
    expect(metrics.outperformancePct).toBeCloseTo(-15)
    expect(metrics.outperformanceProfit).toBeCloseTo(-150)
  })

  it('keeps Buy & Hold money absent without a starting equity', () => {
    const metrics = computeStrategyMetrics(result(MIXED), {
      candles: [candle(100), candle(125)],
    })
    expect(metrics.buyAndHoldReturnPct).toBeCloseTo(25)
    expect(metrics.buyAndHoldProfit).toBeUndefined()
    expect(metrics.outperformancePct).toBeUndefined()
    expect(metrics.outperformanceProfit).toBeUndefined()
  })
})

// The expected values below were produced by the canonical signed
// reference implementation (Simon's MuZero src/metrics/stern.py) on
// the same streams and capital, so the port is pinned to the
// definition, not to a reading of it. The positive-stream values are
// unchanged from the earlier unsigned persona version: the signed
// definition only re-scores the cases that used to collapse to 0.
// The sub-20 values pin the trade-count factor (decision A,
// 2026-12-31): they were produced by an independent replica of the
// same raw computation with the factor applied, a replica that
// reproduces every >= 20 value above exactly.
describe('computeSternScore', () => {
  const CAPITAL = 10_000

  // 25 trades, net +1990 on 10,000: a mixed, clearly positive stream.
  const MIXED_25 = [
    300, -150, 220, -80, 410, -260, 180, 90, -120, 350, -200, 140, 260, -60, 190, -310, 420, 110,
    -90, 230, -170, 280, 130, -40, 160,
  ]

  it('scores a mixed positive stream of 25 trades', () => {
    expect(computeSternScore(MIXED_25, CAPITAL)).toBeCloseTo(29.83633450057498, 6)
  })

  it('scores a stream at exactly the 20-trade minimum', () => {
    const twenty = [
      120, -60, 90, -40, 150, -80, 110, -50, 130, -70, 100, -30, 140, -90, 160, -20, 80, -45, 105,
      95,
    ]
    expect(computeSternScore(twenty, CAPITAL)).toBeCloseTo(25.600592210404823, 6)
  })

  it('scores a longer steady stream higher than a shorter one', () => {
    const forty: number[] = []
    for (let i = 0; i < 20; i += 1) {
      forty.push(250, -100)
    }
    expect(computeSternScore(forty, CAPITAL)).toBeCloseTo(36.876576308766616, 6)
  })

  it('scores a 19-trade stream at the factor-shrunk value, not 0', () => {
    // Raw 24.787647793296106 at 19 trades, times sqrt(19/20).
    expect(computeSternScore(MIXED_25.slice(0, 19), CAPITAL)).toBeCloseTo(24.160010533281486, 6)
  })

  it('scores a 10-trade stream at half-root weight', () => {
    // Raw 27.75790328878732 at 10 trades, times sqrt(10/20).
    expect(computeSternScore(MIXED_25.slice(0, 10), CAPITAL)).toBeCloseTo(19.627801647021883, 6)
  })

  it('scores a 5-trade stream at half weight', () => {
    // Raw 42.7835992576306 at 5 trades, times sqrt(5/20) = 0.5.
    expect(computeSternScore(MIXED_25.slice(0, 5), CAPITAL)).toBeCloseTo(21.3917996288153, 6)
  })

  it('shrinks a thin losing stream toward 0 by the same factor', () => {
    // Raw -2.4949697361098395 at 10 trades, times sqrt(10/20): the
    // sign survives, the magnitude shrinks, exactly as on the
    // positive side.
    const losing = [
      -200, 50, -180, 40, -160, 30, -140, 60, -120, 20, -100, 45, -90, 35, -80, 25, -70, 55, -60,
      15, -50, 65, -40, 10, -30,
    ]
    expect(computeSternScore(losing.slice(0, 10), CAPITAL)).toBeCloseTo(-1.7642100192584786, 6)
    expect(computeSternScore(losing.slice(0, 19), CAPITAL)).toBeCloseTo(-6.234124158473541, 6)
  })

  it('returns 0 for a single trade, whose raw score is 0 on both sides', () => {
    expect(computeSternScore([300], CAPITAL)).toBe(0)
    expect(computeSternScore([-200], CAPITAL)).toBe(0)
  })

  it('returns 0 with no trades at all', () => {
    expect(computeSternScore([], CAPITAL)).toBe(0)
  })

  it('floors a ruined stream at -100 below 20 trades too', () => {
    expect(computeSternScore([100, -CAPITAL, 50, -20, 30], CAPITAL)).toBe(-100)
  })

  it('returns -100 for a non-finite trade below 20 trades too', () => {
    expect(computeSternScore([100, Number.NaN, 50], CAPITAL)).toBe(-100)
  })

  it('returns 0 below 20 trades when no trade lost, because downside deviation is zero', () => {
    expect(
      computeSternScore(
        Array.from({ length: 10 }, () => 100),
        CAPITAL,
      ),
    ).toBe(0)
  })

  it('returns 0 when no trade lost, because downside deviation is zero', () => {
    expect(
      computeSternScore(
        Array.from({ length: 25 }, () => 100),
        CAPITAL,
      ),
    ).toBe(0)
  })

  it('scores a losing stream negatively, by its worst drawdown', () => {
    const losing = [
      -200, 50, -180, 40, -160, 30, -140, 60, -120, 20, -100, 45, -90, 35, -80, 25, -70, 55, -60,
      15, -50, 65, -40, 10, -30,
    ]
    // Worst drawdown 7.06% of capital, confidence at 25 trades 0.6225:
    // -(0.0706 / 0.10) * 0.6225 * 20.
    expect(computeSternScore(losing, CAPITAL)).toBeCloseTo(-8.788569393918548, 6)
  })

  it('scores a losing stream at -20 when its worst drawdown is the 10% reference depth', () => {
    // +10% first so the curve has a peak, then -10% back off it: the
    // worst drawdown is exactly the reference depth, the run ends
    // below its start, and 200 trades put confidence at ~1.
    const stream = [1000, -1000, ...Array.from({ length: 198 }, () => 0)]
    expect(computeSternScore(stream, CAPITAL)).toBeCloseTo(-20, 3)
  })

  it('scores a losing stream at -50 when its worst drawdown is 25%', () => {
    const stream = [1000, -2500, ...Array.from({ length: 198 }, () => 0)]
    expect(computeSternScore(stream, CAPITAL)).toBeCloseTo(-50, 3)
  })

  it('floors a losing stream at -100 once its drawdown passes 50%', () => {
    const stream = [1000, -6000, ...Array.from({ length: 198 }, () => 0)]
    expect(computeSternScore(stream, CAPITAL)).toBe(-100)
  })

  it('returns -100 when a single trade wipes out the capital', () => {
    const ruined = [...MIXED_25.slice(0, 24), -CAPITAL]
    expect(computeSternScore(ruined, CAPITAL)).toBe(-100)
  })

  it('returns -100 when a trade result is not finite', () => {
    const corrupt = [...MIXED_25.slice(0, 24), Number.NaN]
    expect(computeSternScore(corrupt, CAPITAL)).toBe(-100)
    const infinite = [...MIXED_25.slice(0, 24), Number.POSITIVE_INFINITY]
    expect(computeSternScore(infinite, CAPITAL)).toBe(-100)
  })

  it('returns 0 without a usable risk capital', () => {
    expect(computeSternScore(MIXED_25, undefined)).toBe(0)
    expect(computeSternScore(MIXED_25, 0)).toBe(0)
  })

  it("flows into the metrics from the run's daily equity path over its window", () => {
    // The standard reading (since 2027-01-02) consumes the equity
    // curve, not the trade list: the same MIXED_25 stream, one exit
    // per day over 25 days, the curve built additively from the
    // PnLs. The count reading of this stream is 29.836... (pinned
    // above); the window reading of the curve differs, because it
    // compounds on the moving equity and annualises over 25 days.
    let equity = CAPITAL
    const points = [{ timeMs: 0, equity }]
    MIXED_25.forEach((pnl, index) => {
      equity += pnl
      points.push({ timeMs: (index + 1) * 86_400_000, equity })
    })
    const metrics = computeStrategyMetrics({
      ...result(MIXED_25.map((pnl) => trade(pnl))),
      equity: points,
    })
    expect(metrics.sternScore).toBe(computeSternScoreByWindow(points))
    expect(metrics.sternScore).toBeCloseTo(29.05116721264601, 6)
  })
})

describe('sternTradeFactor', () => {
  it('is 0 with no trades, so an empty book scores 0 by construction', () => {
    expect(sternTradeFactor(0)).toBe(0)
  })

  it('gives a single trade the square root of a twentieth', () => {
    expect(sternTradeFactor(1)).toBeCloseTo(0.22360679774997896, 12)
  })

  it('halves the score at 5 trades', () => {
    expect(sternTradeFactor(5)).toBe(0.5)
  })

  it('scales by about 0.71 at 10 trades', () => {
    expect(sternTradeFactor(10)).toBeCloseTo(0.7071067811865476, 12)
  })

  it('nearly reaches full weight at 19 trades', () => {
    expect(sternTradeFactor(19)).toBeCloseTo(0.9746794344808963, 12)
  })

  it('is exactly 1 at the full-weight count of 20', () => {
    expect(sternTradeFactor(20)).toBe(1)
  })

  it('stays 1 far above the full-weight count', () => {
    expect(sternTradeFactor(100)).toBe(1)
  })
})
