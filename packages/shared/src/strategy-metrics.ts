export interface StrategyMetrics {
  readonly netProfit: number
  readonly netProfitPct: number | undefined
  readonly grossProfit: number
  /** Signed: the sum of losing P&L, so zero or negative. */
  readonly grossLoss: number
  readonly profitFactor: number | undefined
  readonly maxDrawdown: number | undefined
  readonly maxDrawdownPct: number | undefined
  readonly totalTrades: number
  readonly percentProfitable: number | undefined
  readonly winningTrades: number
  readonly losingTrades: number
  readonly avgTrade: number | undefined
  readonly avgWinningTrade: number | undefined
  readonly avgLosingTrade: number | undefined
  readonly largestWinningTrade: number | undefined
  readonly largestLosingTrade: number | undefined
  readonly avgBarsInTrade: number | undefined
  readonly sharpeRatio: number | undefined
  readonly sortinoRatio: number | undefined
  /** False when the timeframe is unknown and the ratios are per-bar. */
  readonly ratiosAnnualised: boolean
  readonly calmarRatio: number | undefined
  /**
   * Always a number on STERN's signed scale (-100..100): 0 only where
   * no score exists at all (no trades, no usable capital); runs below
   * 20 trades carry their score scaled by the trade-count factor.
   */
  readonly sternScore: number
  readonly buyAndHoldReturnPct: number | undefined
}
