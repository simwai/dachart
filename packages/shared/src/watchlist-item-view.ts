import { type CandleSource } from "./candle.js"

export interface WatchlistItemView {
  readonly id: string
  readonly symbolId: string
  readonly source: CandleSource
  readonly createdAt: string
}
