import { type CandleSource } from "./candle.js"

export interface StreamUnsubscribeMessage {
  readonly type: "unsubscribe"
  readonly symbolId: string
  readonly timeframe: string
  readonly source?: CandleSource | undefined
}
