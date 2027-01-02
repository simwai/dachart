/**
 * The pane stack's range-sync currency: a visible window in epoch
 * seconds. The stack used to copy logical (bar-index) ranges between
 * the main chart and the sub-pane charts, but the two sides' index
 * bases diverge — the main chart renders the live market series,
 * which history backfill prepends older bars to, while a sub-pane's
 * series is built from its run's frozen candle snapshot, so the same
 * logical range denotes different times in each chart and a deep pan
 * pushed the sub-pane's window past its series' end (the MACD line
 * ending mid-pane). Series points are time-keyed from each run's own
 * candles, so a time window aligns every pane regardless of how many
 * bars each side holds.
 */
export interface VisibleTimeRange {
  readonly from: number
  readonly to: number
}
