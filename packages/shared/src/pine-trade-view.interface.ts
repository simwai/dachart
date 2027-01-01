export interface PineTradeView {
  readonly id: string
  readonly entryId?: string
  readonly exitId?: string
  readonly direction: 'long' | 'short'
  readonly entryTimeMs: number
  readonly entryPrice: number
  readonly exitTimeMs: number
  readonly exitPrice: number
  readonly qty: number
  readonly pnl: number
  readonly entryBarIndex?: number
  readonly exitBarIndex?: number
}
