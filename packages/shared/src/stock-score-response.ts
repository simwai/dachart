import { type AnalystConsensusResult } from "./analyst-consensus-result.js"
import { type ModelValueResult } from "./model-value-result.js"
import { type StockScoreResult } from "./stock-score-result.js"

export interface StockScoreResponse {
  readonly symbolId: string
  readonly source: "yahoo"
  readonly fetchedAt: string
  readonly currency: string | null
  readonly price: number | null
  /** Null when the symbol carries no financial data (ETFs, funds): no score block. */
  readonly score: StockScoreResult | null
  readonly analyst: AnalystConsensusResult | null
  readonly modelValue: ModelValueResult | null
}
