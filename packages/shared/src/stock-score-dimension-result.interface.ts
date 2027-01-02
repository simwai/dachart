import { type StockScoreDimensionKey, type StockScoreDimensionState } from './api-types.js'
import { type StockScoreCheckResult } from './stock-score-check-result.interface.js'

export interface StockScoreDimensionResult {
  readonly key: StockScoreDimensionKey
  readonly state: StockScoreDimensionState
  readonly passed: number
  readonly run: number
  readonly checks: readonly StockScoreCheckResult[]
  readonly note: 'financialSector' | 'roeDistorted' | null
}
