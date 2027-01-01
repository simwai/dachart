export interface BookedTrade {
  readonly engineTradeId: string
  readonly intentId: string
  readonly direction: 'long' | 'short'
  readonly entryTimeMs: number
  readonly exitTimeMs: number
  readonly entryPrice: number
  readonly exitPrice: number
  readonly qty: number
  readonly pnl: number
}
