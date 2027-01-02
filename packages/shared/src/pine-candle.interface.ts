/** One candle in the engine's own shape (epoch ms OHLCV, nothing else). */
export interface PineCandle {
  readonly time: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
  readonly volume: number
}
