import { describe, expect, it } from 'vitest'

import { type PineTradeView } from '../packages/shared/src/pine-trade-view.interface.js'
import {
  computeSternScore,
  computeSternScoreByDates,
} from '../packages/shared/src/strategy-metrics-helpers.js'

// The date-based STERN variant is a comparison arm, identical in
// every component except the time basis: the count function
// annualises over the trade count (every trade is one of 365
// periods in a year), the variant over the trade list's real
// calendar span. (The product's standard since 2027-01-02 is the
// window reading in stern-window-variant.test.ts; both functions
// here stay as labelled arms.) These tests pin both the variant's
// own behaviour and the known divergence between the two readings,
// so the difference stays a documented fact instead of silently
// closing or widening.

const CAPITAL = 10_000
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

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

/** Alternating +win/−loss trades, one every `stepDays`, first entry
 * at t=0 and the last exit exactly at `spanDays` so two streams can
 * share one calendar span endpoint for endpoint. */
function alternating(
  count: number,
  win: number,
  loss: number,
  stepDays: number,
  spanDays: number,
): PineTradeView[] {
  const trades: PineTradeView[] = []
  for (let i = 0; i < count; i += 1) {
    const entry = i * stepDays * DAY_MS
    const exit = i === count - 1 ? spanDays * DAY_MS : entry + HOUR_MS
    trades.push(datedTrade(i % 2 === 0 ? win : loss, entry, exit))
  }
  return trades
}

describe('computeSternScoreByDates', () => {
  // The critic's pair, over the SAME 360-day calendar span: A makes
  // +12.4% in 60 trades with a 0.8% max drawdown, B makes +42.4% in
  // 360 trades with a 0.5% max drawdown. B is better on every real
  // dimension; the count basis crowns A anyway, because 60 trades
  // annualise as 60/365 of a year and inflate A's CAGR past B's.
  const spanDays = 360
  const a = alternating(60, 120, -80, 6, spanDays)
  const b = alternating(360, 70, -50, 1, spanDays)
  const aPnls = a.map((trade) => trade.pnl)
  const bPnls = b.map((trade) => trade.pnl)

  it('pins the shipped count basis ranking A above B (the known divergence)', () => {
    expect(computeSternScore(aPnls, CAPITAL)).toBeCloseTo(18.8, 1)
    expect(computeSternScore(bPnls, CAPITAL)).toBeCloseTo(16.4, 1)
    expect(computeSternScore(aPnls, CAPITAL)).toBeGreaterThan(computeSternScore(bPnls, CAPITAL))
  })

  it('ranks B above A on the calendar basis over the same span', () => {
    const datedA = computeSternScoreByDates(a, CAPITAL)
    const datedB = computeSternScoreByDates(b, CAPITAL)
    expect(datedB).toBeGreaterThan(datedA)
    // B trades about once a day for about a year, so its two
    // readings nearly coincide; A's count basis was the inflated
    // one, and its date reading falls back to the honest level.
    expect(datedB).toBeCloseTo(computeSternScore(bPnls, CAPITAL), 0)
    expect(datedA).toBeLessThan(computeSternScore(aPnls, CAPITAL))
  })

  it('agrees closely with the shipped score when trades really fall one per day', () => {
    // 40 trades, one a day: the count basis (40 periods of 365) and
    // the calendar basis (a 39-day span) describe nearly the same
    // year fraction, so the two scores sit within a point.
    const daily: PineTradeView[] = []
    for (let i = 0; i < 20; i += 1) {
      daily.push(datedTrade(250, i * 2 * DAY_MS, i * 2 * DAY_MS + HOUR_MS))
      daily.push(datedTrade(-100, (i * 2 + 1) * DAY_MS, (i * 2 + 1) * DAY_MS + HOUR_MS))
    }
    const shipped = computeSternScore(
      daily.map((trade) => trade.pnl),
      CAPITAL,
    )
    const dated = computeSternScoreByDates(daily, CAPITAL)
    expect(shipped).toBeCloseTo(36.876576308766616, 6)
    expect(Math.abs(dated - shipped)).toBeLessThan(1)
  })

  it('scores a losing stream negatively on the calendar basis too', () => {
    const losingPnls = [
      -200, 50, -180, 40, -160, 30, -140, 60, -120, 20, -100, 45, -90, 35, -80, 25, -70, 55, -60,
      15, -50, 65, -40, 10, -30,
    ]
    const losing = losingPnls.map((pnl, i) => datedTrade(pnl, i * DAY_MS, i * DAY_MS + HOUR_MS))
    expect(computeSternScoreByDates(losing, CAPITAL)).toBeLessThan(0)
    expect(computeSternScoreByDates(losing, CAPITAL)).toBeCloseTo(
      computeSternScore(losingPnls, CAPITAL),
      0,
    )
  })

  it('returns 0 when every trade sits at the same instant (no span to annualise over)', () => {
    const instant = Array.from({ length: 25 }, (_, i) =>
      datedTrade(i % 2 === 0 ? 120 : -80, 1_700_000_000_000, 1_700_000_000_000),
    )
    // The count basis scores this stream well above 0; the variant
    // must not fall back to it — no span means unscored.
    expect(computeSternScore(instant.map((trade) => trade.pnl), CAPITAL)).toBeGreaterThan(0)
    expect(computeSternScoreByDates(instant, CAPITAL)).toBe(0)
  })

  it('returns 0 when a trade time is missing (non-finite)', () => {
    const broken = alternating(25, 120, -80, 1, 25)
    const withNaN: PineTradeView[] = [
      ...broken.slice(0, 24),
      datedTrade(120, Number.NaN, Number.NaN),
    ]
    expect(computeSternScoreByDates(withNaN, CAPITAL)).toBe(0)
  })

  it('scores a stream inside a single day without inventing a span', () => {
    // 25 trades inside one day: the annualisation over ~1/365 of a
    // year is the definition's own arithmetic, and a strongly
    // positive stream saturates the scale rather than failing.
    const intraday = Array.from({ length: 25 }, (_, i) =>
      datedTrade(i % 2 === 0 ? 300 : -150, i * 30 * 60_000, i * 30 * 60_000 + 15 * 60_000),
    )
    const score = computeSternScoreByDates(intraday, CAPITAL)
    expect(Number.isFinite(score)).toBe(true)
    expect(score).toBeGreaterThan(0)
  })

  it('mirrors the shipped thin-data and corrupt-data cases', () => {
    const one = [datedTrade(100, 0, HOUR_MS)]
    expect(computeSternScoreByDates(one, CAPITAL)).toBe(0)
    expect(computeSternScoreByDates(alternating(25, 120, -80, 1, 25), undefined)).toBe(0)
    expect(computeSternScoreByDates(alternating(25, 120, -80, 1, 25), 0)).toBe(0)
    const corrupt = alternating(25, 120, -80, 1, 25)
    const withBadPnl: PineTradeView[] = [
      ...corrupt.slice(0, 24),
      datedTrade(Number.NaN, 24 * DAY_MS, 25 * DAY_MS),
    ]
    expect(computeSternScoreByDates(withBadPnl, CAPITAL)).toBe(-100)
    const ruined = alternating(25, 120, -80, 1, 25)
    const withRuin: PineTradeView[] = [
      ...ruined.slice(0, 24),
      datedTrade(-CAPITAL, 24 * DAY_MS, 25 * DAY_MS),
    ]
    expect(computeSternScoreByDates(withRuin, CAPITAL)).toBe(-100)
  })
})
