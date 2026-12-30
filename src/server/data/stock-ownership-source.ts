import { type StockOwnershipData } from "../../shared/api-types.js"
import { type Result } from "super-result"

export interface StockOwnershipSource {
  fetchOwnership(symbolId: string): Promise<Result<StockOwnershipData, Error>>
}
