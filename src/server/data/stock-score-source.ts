import { type StockScoreInputs } from "../../shared/stock-score-inputs.js"
import { type Result } from "super-result"

export interface StockScoreSource {
  fetchScoreInputs(symbolId: string): Promise<Result<StockScoreInputs, Error>>
}
