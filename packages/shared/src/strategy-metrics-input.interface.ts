import { type PineCandle } from './pine-candle.interface.js'

export interface StrategyMetricsInput {
  /** App timeframe spelling ("1h", "4h", ...); absent = ratios stay per-bar. */
  readonly timeframe?: string | undefined
  /** The bars the run executed on; absent = no Buy & Hold figure. */
  readonly candles?: readonly PineCandle[] | undefined
}
