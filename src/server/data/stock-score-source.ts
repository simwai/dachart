import { type StockScoreInputs } from "../../shared/api-types.js"
import { type Result } from "super-result"

export interface StockScoreSource {
  fetchScoreInputs(symbolId: string): Promise<Result<StockScoreInputs, Error>>
}
