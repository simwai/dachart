// The trade-based half of StrategyMetrics, computed for one side of
// the market only. Equity-curve figures (drawdown, Sharpe, Sortino,
// Calmar, STERN, CAGR, Buy & Hold) describe the whole run's single
// equity path and have no per-side reading, so they are not here;
// everything in this shape derives from the side's own closed trades.
export interface StrategySideMetrics {
  readonly netProfit: number
  readonly grossProfit: number
  /** Signed: the sum of losing P&L, so zero or negative. */
  readonly grossLoss: number
  readonly profitFactor: number | undefined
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
}
