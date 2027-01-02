/** A position the book currently holds, as the risk engine sees it:
 * the ledger's booked truth, never the strategy's intention. */
export interface RiskOpenPosition {
  readonly symbolId: string
  readonly direction: 'long' | 'short'
  readonly qty: number
  readonly avgPrice: number
}
