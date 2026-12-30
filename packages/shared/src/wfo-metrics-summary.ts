// ---------------------------------------------------------------------------
// Records

/** The fold/OOS metrics a record carries; null is "not available",
 * because a record is JSON and undefined does not survive it. */
export interface WfoMetricsSummary {
  readonly netProfit: number
  readonly netProfitPct: number | null
  readonly grossProfit: number
  readonly grossLoss: number
  readonly profitFactor: number | null
  readonly closedTrades: number
  readonly winRatePct: number | null
  readonly maxDrawdown: number | null
  readonly maxDrawdownPct: number | null
  readonly stern: number
  readonly calmar: number | null
}
