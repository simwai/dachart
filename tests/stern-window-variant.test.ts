import { describe, expect, it } from 'vitest'

import { type PineEquityPoint } from '../packages/shared/src/pine-equity-point.interface.js'
import { type PineTradeView } from '../packages/shared/src/pine-trade-view.interface.js'
import {
  computeSternScore,
  computeSternScoreByDates,
  computeSternScoreByWindow,
} from '../packages/shared/src/strategy-metrics-helpers.js'

// The fixed-window STERN variant reads the run's equity curve
// aggregated to calendar days over the whole evaluation window, so
// every candidate over the same window shares one denominator and
// idle days inside the window count as the flat 0% days they are.
// It was built as a comparison arm beside the trade-count score and
// became DaChart's standard on 2027-01-02 (Simon's decision after
// the three-way measurement); tests/stern-standard.test.ts pins
// that the product's score path reads this function. These tests
// pin its behaviour and its relation to the other two readings, so
// the three-way comparison stays a documented fact.

const CAPITAL = 10_000
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const START = Date.UTC(2026, 0, 1)

/** Equity curve from a daily-return stream: the opening point at
 * the window start, then one point inside each day carrying that
 * day's end equity. */
function curveFromDailyReturns(returns: readonly number[]): PineEquityPoint[] {
  const points: PineEquityPoint[] = [{ timeMs: START, equity: CAPITAL }]
  let equity = CAPITAL
  returns.forEach((value, i) => {
    equity *= 1 + value
    points.push({ timeMs: START + i * DAY_MS + 12 * HOUR_MS, equity })
  })
  return points
}

/** A window of flat days with trades landing on the given days;
 * the trade figures are equity returns, as a curve carries them. */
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

function datedTrade(pnl: number, entryMs: number, exitMs: number): PineTradeView {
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

describe('computeSternScoreByWindow', () => {
  // The critic's pair over the same 360-day window, read off an
  // equity curve: A exits every 6 days (+1.2%/−0.8% alternating),
  // B exits daily (+0.7%/−0.5%). B is better on every real
  // dimension; the count basis crowns A (18.80 vs 16.39, pinned in
  // stern-date-variant.test.ts).
  const aCurve = curveFromDailyReturns(
    dailyReturnsForTrades(
      360,
      Array.from({ length: 60 }, (_, k) => ({
        day: 6 * k + 5,
        ret: k % 2 === 0 ? 0.012 : -0.008,
      })),
    ),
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

  it('ranks the critic pair B above A, like the date basis and unlike the count basis', () => {
    const windowA = computeSternScoreByWindow(aCurve)
    const windowB = computeSternScoreByWindow(bCurve)
    expect(windowB).toBeGreaterThan(windowA)
    expect(windowA).toBeCloseTo(10.47, 1)
    expect(windowB).toBeCloseTo(16.4, 1)
  })

  it('nearly coincides with the date basis for a stream that trades every day of the window', () => {
    // B's trades ARE its daily returns, one per day across the
    // whole window, so the span basis and the window basis read
    // the same stream over the same year fraction.
    const bTrades = Array.from({ length: 360 }, (_, k) =>
      datedTrade(
        k % 2 === 0 ? 70 : -50,
        START + k * DAY_MS,
        START + k * DAY_MS + HOUR_MS,
      ),
    )
    // The date arm reads pnls on fixed capital, the window arm
    // compounds on the curve; at these sizes the two bases track
    // within a fraction of a point.
    expect(
      Math.abs(computeSternScoreByWindow(bCurve) - computeSternScoreByDates(bTrades, CAPITAL)),
    ).toBeLessThan(0.5)
  })

  it('agrees with the date basis within the compounding-base drift for a daily-exit stream', () => {
    // 40 trades, one exit a day over 40 days, pnls on fixed
    // capital; the curve is built additively from the same pnls,
    // so its daily returns are pnl / current equity and shrink as
    // the equity grows (+30% over the window). The window reading
    // sits below the fixed-base readings for exactly that reason,
    // and within two points of both.
    const pnls: number[] = []
    for (let i = 0; i < 20; i += 1) {
      pnls.push(250, -100)
    }
    const trades = pnls.map((pnl, i) =>
      datedTrade(pnl, START + i * DAY_MS, START + i * DAY_MS + HOUR_MS),
    )
    let equity = CAPITAL
    const points: PineEquityPoint[] = [{ timeMs: START, equity }]
    pnls.forEach((pnl, i) => {
      equity += pnl
      points.push({ timeMs: START + i * DAY_MS + 12 * HOUR_MS, equity })
    })
    const window = computeSternScoreByWindow(points)
    expect(Math.abs(window - computeSternScoreByDates(trades, CAPITAL))).toBeLessThan(2)
    expect(Math.abs(window - computeSternScore(pnls, CAPITAL))).toBeLessThan(2)
  })

  it('charges idle time inside the window: the same active days score lower in a longer window', () => {
    // 30 active days (+1%/−0.5% alternating) fill a 30-day window
    // completely, then sit at the head of a 360-day window with
    // 330 flat days behind them. Same trades, same total growth —
    // the longer window annualises it over twelve times the years.
    const active = Array.from({ length: 30 }, (_, k) => (k % 2 === 0 ? 0.01 : -0.005))
    const full = computeSternScoreByWindow(curveFromDailyReturns(active))
    const idle = computeSternScoreByWindow(
      curveFromDailyReturns([...active, ...Array.from({ length: 330 }, () => 0)]),
    )
    expect(full).toBeCloseTo(23.47, 1)
    expect(idle).toBeCloseTo(12.89, 1)
    expect(idle).toBeLessThan(full)
  })

  it('scores a losing stream negatively, through the same negative branch as the other arms', () => {
    const losing = Array.from({ length: 60 }, (_, k) => (k % 2 === 0 ? -0.01 : 0.004))
    expect(computeSternScoreByWindow(curveFromDailyReturns(losing))).toBeLessThan(0)
  })

  it('returns 0 for an empty or single-point curve (no daily series)', () => {
    expect(computeSternScoreByWindow([])).toBe(0)
    expect(computeSternScoreByWindow([{ timeMs: START, equity: CAPITAL }])).toBe(0)
  })

  it('returns 0 when the whole window sits inside one calendar day', () => {
    const intraday: PineEquityPoint[] = [
      { timeMs: START, equity: CAPITAL },
      { timeMs: START + 6 * HOUR_MS, equity: CAPITAL * 1.05 },
      { timeMs: START + 12 * HOUR_MS, equity: CAPITAL * 1.09 },
    ]
    expect(computeSternScoreByWindow(intraday)).toBe(0)
  })

  it('returns 0 when the opening equity is not positive (no base to form returns against)', () => {
    const zeroStart: PineEquityPoint[] = [
      { timeMs: START, equity: 0 },
      { timeMs: START + DAY_MS, equity: 100 },
      { timeMs: START + 2 * DAY_MS, equity: 110 },
    ]
    expect(computeSternScoreByWindow(zeroStart)).toBe(0)
    const negativeStart = zeroStart.map((point) =>
      point.equity === 0 ? { ...point, equity: -50 } : point,
    )
    expect(computeSternScoreByWindow(negativeStart)).toBe(0)
  })

  it('floors a day that wipes out the equity at −100 (ruin), like both other arms', () => {
    const ruined: PineEquityPoint[] = [
      { timeMs: START, equity: CAPITAL },
      { timeMs: START + 12 * HOUR_MS, equity: CAPITAL * 1.02 },
      { timeMs: START + DAY_MS + 12 * HOUR_MS, equity: 0 },
      { timeMs: START + 2 * DAY_MS + 12 * HOUR_MS, equity: 0 },
    ]
    expect(computeSternScoreByWindow(ruined)).toBe(-100)
  })

  it('mirrors the corrupt-data cases: non-finite equity is −100, a non-finite time is unscored', () => {
    const badEquity: PineEquityPoint[] = [
      { timeMs: START, equity: CAPITAL },
      { timeMs: START + 12 * HOUR_MS, equity: Number.NaN },
      { timeMs: START + DAY_MS + 12 * HOUR_MS, equity: CAPITAL },
    ]
    expect(computeSternScoreByWindow(badEquity)).toBe(-100)
    const badTime: PineEquityPoint[] = [
      { timeMs: START, equity: CAPITAL },
      { timeMs: Number.NaN, equity: CAPITAL * 1.01 },
      { timeMs: START + DAY_MS + 12 * HOUR_MS, equity: CAPITAL * 1.02 },
    ]
    expect(computeSternScoreByWindow(badTime)).toBe(0)
  })
})
