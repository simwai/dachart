import type { FundingRatePoint } from './api-types.js'

import { type FundingPriceBar } from './funding-price-bar.interface.js'

import { type FundingTradeInput } from './funding-trade-input.interface.js'

import { type FundingRange } from './funding-range.interface.js'

import { type FundingReport } from './funding-report.interface.js'

function priceAtOrBefore(bars: readonly FundingPriceBar[], timeMs: number): number | undefined {
  let lo = 0
  let hi = bars.length - 1
  let found: number | undefined
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const bar = bars[mid] as FundingPriceBar
    if (bar.time <= timeMs) {
      found = bar.close
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return found
}

// No venue in the tester settles funding less often than every eight
// hours, so a stretch of the served series longer than a day without
// a settlement is never a quiet market: it is a hole (a retention
// floor at the head of the series, an upstream outage in the middle)
// where settlements may have happened that the series does not show.
const MAX_FUNDING_GAP_MS = 24 * 3_600_000

interface FundingHole {
  readonly startMs: number
  readonly endMs: number
}

// The stretches of the requested range the point list cannot vouch
// for: before its first point, when that point starts more than a
// day after the range does (the venue's history is shallower than
// the range — OKX serves ~3 months, Bitget 90 days, Gate 180 days,
// Kraken Futures ~380 days), and every over-a-day gap between
// consecutive points.
function fundingHoles(
  sorted: readonly FundingRatePoint[],
  range: FundingRange,
): readonly FundingHole[] {
  const holes: FundingHole[] = []
  const first = sorted[0]
  if (first !== undefined && first.timeMs - range.sinceMs > MAX_FUNDING_GAP_MS) {
    holes.push({ startMs: range.sinceMs, endMs: first.timeMs })
  }
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1] as FundingRatePoint
    const next = sorted[i] as FundingRatePoint
    if (next.timeMs - prev.timeMs > MAX_FUNDING_GAP_MS) {
      holes.push({ startMs: prev.timeMs, endMs: next.timeMs })
    }
  }
  return holes
}

function tradeFunding(
  trade: FundingTradeInput,
  points: readonly FundingRatePoint[],
  bars: readonly FundingPriceBar[],
  range: FundingRange,
  holes: readonly FundingHole[],
): number | null {
  if (trade.entryTimeMs < range.sinceMs || trade.exitTimeMs > range.untilMs) {
    return null
  }
  // A hold that overlaps a hole may have settled inside it; pricing
  // those settlements at zero would understate the cost figure, so
  // the trade reports as uncovered instead.
  for (const hole of holes) {
    if (trade.entryTimeMs < hole.endMs && trade.exitTimeMs > hole.startMs) {
      return null
    }
  }
  // Longs pay at a positive rate and shorts receive it, so the amount
  // received carries the opposite sign of the rate for a long.
  const receivedSign = trade.direction === 'long' ? -1 : 1
  let received = 0
  for (const point of points) {
    // The settlement at the entry instant belongs to whoever held
    // before the fill; the one at the exit instant still hits the
    // position, because the exit fill settles after it.
    if (point.timeMs <= trade.entryTimeMs) {
      continue
    }
    if (point.timeMs > trade.exitTimeMs) {
      break
    }
    // The tester has no mark-price series, so settlement is priced off
    // the last bar close at or before the funding timestamp -- the same
    // price basis every other tester figure uses.
    const price = priceAtOrBefore(bars, point.timeMs)
    if (price === undefined) {
      return null
    }
    received += receivedSign * point.rate * trade.qty * price
  }
  return received
}

/**
 * The point list is the exchange's served history for the range (the
 * server paginates until the exchange has no more), so within the
 * stretches it covers, a trade with no funding timestamp in its
 * window genuinely settled zero times. The stretches it does not
 * cover — a head that starts late because the venue's retention is
 * shallower than the range, or an over-a-day hole in the middle —
 * mark the trades they touch as uncovered (null) rather than zero:
 * an unavailable figure is honest, an understated one is not.
 */
export function computeFundingReport(
  trades: readonly FundingTradeInput[],
  points: readonly FundingRatePoint[],
  bars: readonly FundingPriceBar[],
  range: FundingRange,
): FundingReport {
  if (points.length === 0 || trades.length === 0) {
    return { perTrade: trades.map(() => null), total: null }
  }
  const sorted = [...points].sort((a, b) => a.timeMs - b.timeMs)
  const holes = fundingHoles(sorted, range)
  const perTrade = trades.map((trade) => tradeFunding(trade, sorted, bars, range, holes))
  const total = perTrade.includes(null)
    ? null
    : perTrade.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  return { perTrade, total }
}
