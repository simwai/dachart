import { type Candle } from './candle.js'

export interface StreamCandleMessage {
  readonly type: 'candle'
  readonly candle: Candle
}
