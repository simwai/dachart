export interface FundingTradeInput {
  readonly direction: 'long' | 'short'
  readonly qty: number
  readonly entryTimeMs: number
  readonly exitTimeMs: number
}
