import { type PineOpenPositionView } from './pine-open-position-view.interface.js'

// The unrealised result of the still-open position, marked at the
// last bar's close: signed size times the distance from the average
// entry price, so a long profits when the close sits above its entry
// and a short (negative size) when it sits below. Without a last
// close there is no honest mark, so the figure stays absent instead
// of falling back to the entry price (which would fake a flat 0).
export function openPositionPnl(
  openPosition: PineOpenPositionView,
  lastClose: number | undefined,
): number | undefined {
  if (lastClose === undefined) {
    return undefined
  }
  return openPosition.size * (lastClose - openPosition.avgPrice)
}
