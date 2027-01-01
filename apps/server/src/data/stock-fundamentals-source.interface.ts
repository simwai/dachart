import { type StockFundamentalsData } from '@dachart/shared/stock-fundamentals-data.interface.js'
import { type Result } from 'super-result'

export interface StockFundamentalsSource {
  fetchFundamentals(symbolId: string): Promise<Result<StockFundamentalsData, Error>>
}
