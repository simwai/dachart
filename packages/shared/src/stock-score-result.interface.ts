import { type StockScoreDimensionResult } from './stock-score-dimension-result.interface.js'

export interface StockScoreResult {
  readonly passed: number
  readonly run: number
  /** round(100 * passed / run): the aggregate line's shortcut, never a blend. */
  readonly index: number
  readonly dimensions: readonly StockScoreDimensionResult[]
}
