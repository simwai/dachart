import { type Candle } from './candle.interface.js'

export interface StreamCandleMessage {
  readonly type: 'candle'
  readonly candle: Candle
}
