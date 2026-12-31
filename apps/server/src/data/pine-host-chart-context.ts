import { type CandleSource } from "@dachart/shared/candle-schemas.js"

/** What a run's chart series is, for sizing and horizon-filtering the supply. */
export interface PineHostChartContext {
  readonly symbolId: string
  /** App timeframe of the chart ("1h", "1d", ...). */
  readonly timeframe: string
  /**
   * The chart series' feed: "yahoo" (or absent) for stocks, an
   * exchange id for crypto. Only consulted when the script asks for
   * the chart's own symbol — that request keeps the chart's market.
   */
  readonly source?: CandleSource
  readonly firstTimeMs: number
  readonly lastTimeMs: number
}
