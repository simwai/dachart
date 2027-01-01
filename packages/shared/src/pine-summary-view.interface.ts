export interface PineSummaryView {
  readonly netProfit: number
  readonly closedTrades: number
  readonly winRate: number
  /** From the engine's performance report; absent for studies. */
  readonly profitFactor?: number
  readonly maxDrawdown?: number
  readonly percentProfitable?: number
}
