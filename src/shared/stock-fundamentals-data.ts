/**
 * The fundamentals fields of one stock symbol, exactly as the source
 * reported them. Every field is nullable because the source answers
 * per symbol, not per contract: a field it carries no value for
 * stays null and the client renders a dash, never an estimate.
 */
export interface StockFundamentalsData {
  readonly currency: string | null
  /** Latest price from the same quote, used only to place the 52-week range marker. */
  readonly price: number | null
  readonly marketCap: number | null
  readonly trailingPe: number | null
  readonly epsTtm: number | null
  /** Dividend yield as a fraction (0.005 means 0.5%), as the source reports it. */
  readonly dividendYield: number | null
  readonly fiftyTwoWeekHigh: number | null
  readonly fiftyTwoWeekLow: number | null
  /** ISO calendar date (yyyy-mm-dd) of the next earnings report, when the source names one. */
  readonly nextEarningsDate: string | null
}
