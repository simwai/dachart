export interface WatchlistItemRecord {
  readonly id: number
  readonly symbolId: string
  readonly source: "bybit" | "yahoo"
  readonly createdAt: string
}
