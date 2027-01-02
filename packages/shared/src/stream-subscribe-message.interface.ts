import { type CandleSource } from './candle-schemas.js'

export interface StreamSubscribeMessage {
  readonly type: 'subscribe'
  readonly symbolId: string
  readonly timeframe: string
  // Absent means the native Bybit stream: subscriptions predate
  // per-exchange sources on this socket.
  readonly source?: CandleSource | undefined
}
