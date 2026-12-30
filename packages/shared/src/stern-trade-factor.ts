// STERN's trade-count factor: a score earns full weight at 20 trades
// and shrinks toward 0 with the square root of the count below that,
// because a thin sample's magnitude is as uncertain as a thick one's
// is settled. The hard threshold this replaces parked every sub-20
// run at exactly 0, which deleted the difference between a 19-trade
// book and an empty one and let an empty book outrank every negative
// book in a selection. The factor applies to the whole signed score,
// so thin losing runs shrink toward 0 by the same rule.
const STERN_FULL_WEIGHT_TRADES = 20

export function sternTradeFactor(trades: number): number {
  if (trades <= 0) {
    return 0
  }
  return Math.min(1, Math.sqrt(trades / STERN_FULL_WEIGHT_TRADES))
}
