import type { FundingRatePoint } from "./api-types.js"

export interface FundingTradeInput {
  readonly direction: "long" | "short"
  readonly qty: number
  readonly entryTimeMs: number
  readonly exitTimeMs: number
}

export interface FundingPriceBar {
  /** Bar open time, epoch milliseconds. */
  readonly time: number
  readonly close: number
}

export interface FundingRange {
  readonly sinceMs: number
  readonly untilMs: number
}

export interface FundingReport {
  /**
   * Net funding received per input trade, aligned by index (positive:
   * the position received funding; negative: it paid). Null where the
   * trade is not covered -- a partial sum would read as exact while
   * silently understating the cost, so uncovered trades report nothing.
   */
  readonly perTrade: readonly (number | null)[]
  /** Sum over all trades; null when any trade is uncovered. */
  readonly total: number | null
}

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

function tradeFunding(
  trade: FundingTradeInput,
  points: readonly FundingRatePoint[],
  bars: readonly FundingPriceBar[],
  range: FundingRange,
): number | null {
  if (trade.entryTimeMs < range.sinceMs || trade.exitTimeMs > range.untilMs) {
    return null
  }
  // Longs pay at a positive rate and shorts receive it, so the amount
  // received carries the opposite sign of the rate for a long.
  const receivedSign = trade.direction === "long" ? -1 : 1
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
 * The point list is the exchange's complete history for the range (the
 * server paginates until Bybit has no more), so coverage is a range
 * question, not a point-count question: a trade inside the range with
 * no funding timestamp in its window genuinely settled zero times.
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
  const perTrade = trades.map((trade) => tradeFunding(trade, sorted, bars, range))
  const total = perTrade.includes(null)
    ? null
    : perTrade.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  return { perTrade, total }
}
