import { type StockOwnershipData } from '@dachart/shared/stock-ownership-data.interface.js'
import { type Result } from 'super-result'

export interface StockOwnershipSource {
  fetchOwnership(symbolId: string): Promise<Result<StockOwnershipData, Error>>
}
