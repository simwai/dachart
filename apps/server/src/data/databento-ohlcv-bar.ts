// One OHLCV bar from the Databento Historical API, normalised by the
// client: the bar's start as epoch milliseconds and prices already
// converted from Databento's fixed-point integers (units of 1e-9), so
// no consumer ever sees the wire encoding.
export interface DatabentoOhlcvBar {
  readonly timeMs: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
  readonly volume: number
}
