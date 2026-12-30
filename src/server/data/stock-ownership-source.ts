import { type StockOwnershipData } from "../../shared/stock-ownership-data.js"
import { type Result } from "super-result"

export interface StockOwnershipSource {
  fetchOwnership(symbolId: string): Promise<Result<StockOwnershipData, Error>>
}
