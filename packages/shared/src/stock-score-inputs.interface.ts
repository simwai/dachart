/**
 * The raw inputs of the stock score, exactly as the source reported
 * them (unit fixes already applied at the adapter boundary: the
 * debt/equity percent number is a ratio here, the dividend yield a
 * fraction). Every field is nullable because the source answers per
 * symbol; the scoring engine treats a null as "this check cannot
 * run", never as a failed check.
 */
export interface StockScoreInputs {
  readonly currency: string | null
  readonly price: number | null
  readonly trailingPe: number | null
  readonly forwardPe: number | null
  readonly epsTtm: number | null
  readonly epsForward: number | null
  readonly priceToBook: number | null
  readonly priceToSales: number | null
  readonly pegRatio: number | null
  readonly enterpriseToEbitda: number | null
  readonly sharesOutstanding: number | null
  readonly payoutRatio: number | null
  /** Dividend yield as a fraction (0.005 means 0.5%). */
  readonly dividendYield: number | null
  /** Annual dividend per share in the quote currency; null or 0 marks a non-payer. */
  readonly dividendRate: number | null
  readonly totalCash: number | null
  readonly totalDebt: number | null
  /** Debt/equity as a ratio (0.84 means 0.84x), already de-percented. */
  readonly debtToEquity: number | null
  readonly currentRatio: number | null
  readonly quickRatio: number | null
  readonly returnOnEquity: number | null
  readonly returnOnAssets: number | null
  readonly revenueGrowth: number | null
  readonly earningsGrowth: number | null
  readonly operatingMargins: number | null
  readonly profitMargins: number | null
  readonly freeCashflow: number | null
  readonly totalRevenue: number | null
  readonly sector: string | null
  /** False for ETFs and funds, whose payload carries no financialData module. */
  readonly hasFinancialData: boolean
  readonly recommendationMean: number | null
  readonly targetMeanPrice: number | null
  readonly targetHighPrice: number | null
  readonly targetLowPrice: number | null
  readonly analystOpinions: number | null
  readonly strongBuyCount: number | null
  readonly buyCount: number | null
  readonly holdCount: number | null
  readonly sellCount: number | null
  readonly strongSellCount: number | null
}
