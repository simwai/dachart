import { type AnalystConsensusResult } from './analyst-consensus-result.interface.js'
import { type ModelValueResult } from './model-value-result.interface.js'
import { type StockScoreResult } from './stock-score-result.interface.js'

export interface StockScoreComputation {
  readonly score: StockScoreResult | null
  readonly analyst: AnalystConsensusResult | null
  readonly modelValue: ModelValueResult | null
}
