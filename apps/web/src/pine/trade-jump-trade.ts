/**
 * Where a tester trade lives in time: the two instants the jump
 * needs, in epoch milliseconds (the trade view's own units).
 */
export interface TradeJumpTrade {
  readonly entryTimeMs: number
  readonly exitTimeMs: number
}
