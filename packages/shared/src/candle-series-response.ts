import { type Candle } from './candle.js'

export interface CandleSeriesResponse {
  readonly symbolId: string
  readonly timeframe: string
  readonly candles: readonly Candle[]
}
