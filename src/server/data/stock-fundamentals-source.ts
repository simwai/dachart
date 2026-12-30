import { type StockFundamentalsData } from "../../shared/api-types.js"
import { type Result } from "super-result"

export interface StockFundamentalsSource {
  fetchFundamentals(symbolId: string): Promise<Result<StockFundamentalsData, Error>>
}
