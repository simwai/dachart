/** One closed trade's outcome in the book, in exit order — the
 * sequence the streak lock reads. */
export interface RiskClosedResult {
  readonly direction: 'long' | 'short'
  readonly pnl: number
}
