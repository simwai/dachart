import { type CandleSource } from "./candle-schemas.js"

export interface Candle {
  /** Bar open time, epoch milliseconds. */
  readonly timeMs: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
  readonly volume: number
  readonly symbolId: string
  readonly timeframe: string
  readonly source: CandleSource
}
