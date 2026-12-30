export interface FullHistoryOptions {
  /** Bars per endpoint page (the endpoint's own limit). */
  readonly pageSize: number
  /** Bar duration of the pane's timeframe. */
  readonly stepMs: number
  /** Oldest bar time the walk must reach; undefined = everything
   * the source holds (up to the cap). */
  readonly targetStartMs: number | undefined
  /** The series cap (the chart backfill's MAX_SERIES_BARS). */
  readonly maxBars: number
}
