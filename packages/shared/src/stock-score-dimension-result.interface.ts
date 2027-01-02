import { type StockScoreDimensionKey } from './stock-score-dimension-key.type.js'
import { type StockScoreDimensionState } from './stock-score-dimension-state.type.js'
import { type StockScoreCheckResult } from './stock-score-check-result.interface.js'

export interface StockScoreDimensionResult {
  readonly key: StockScoreDimensionKey
  readonly state: StockScoreDimensionState
  readonly passed: number
  readonly run: number
  readonly checks: readonly StockScoreCheckResult[]
  readonly note: 'financialSector' | 'roeDistorted' | null
}
