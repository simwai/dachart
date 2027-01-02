import { type StockFundamentalsData } from './stock-fundamentals-data.interface.js'

export interface StockFundamentalsResponse extends StockFundamentalsData {
  readonly symbolId: string
  readonly source: 'yahoo'
  /** ISO timestamp of the server-side retrieval this block was built from. */
  readonly fetchedAt: string
}
