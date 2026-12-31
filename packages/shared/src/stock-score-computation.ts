import { type AnalystConsensusResult } from './analyst-consensus-result.js'
import { type ModelValueResult } from './model-value-result.js'
import { type StockScoreResult } from './stock-score-result.js'

export interface StockScoreComputation {
  readonly score: StockScoreResult | null
  readonly analyst: AnalystConsensusResult | null
  readonly modelValue: ModelValueResult | null
}
