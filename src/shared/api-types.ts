import { z } from "zod"

import type { AlertCondition } from "./alert.js"
import {
  candleSchema,
  candleSourceSchema,
  SYMBOL_ID_PATTERN,
  symbolRefSchema,
  type Candle,
  type CandleSource,
} from "./candle.js"
import { drawingSchema, drawingSetSchema, type Drawing } from "./drawing.js"
import { layoutStateSchema, type LayoutState } from "./layout.js"

export const authRequestSchema = z.object({
  email: z.string(),
  password: z.string(),
})

export type AuthRequest = z.infer<typeof authRequestSchema>

export interface AuthResponse {
  readonly accessToken: string
  readonly tokenType: "Bearer"
  readonly expiresIn: number
  readonly user: UserView
}

export interface UserView {
  readonly id: string
  readonly email: string
  /** True when the account is on the operator's admin list (feedback inbox). */
  readonly isAdmin: boolean
}

export const userViewSchema = z.object({
  id: z.string(),
  email: z.string(),
  isAdmin: z.boolean(),
})

export const passwordResetRequestSchema = z.object({
  email: z.string(),
})

export type PasswordResetRequest = z.infer<typeof passwordResetRequestSchema>

export const passwordResetConfirmSchema = z.object({
  token: z.string(),
  password: z.string(),
})

export type PasswordResetConfirm = z.infer<typeof passwordResetConfirmSchema>

/** The uniform answer to a reset request: it never reveals whether the email has an account. */
export const passwordResetAcceptedSchema = z.object({
  accepted: z.literal(true),
})

export const passwordResetConfirmedSchema = z.object({
  reset: z.literal(true),
})

export const feedbackCategorySchema = z.enum(["bug", "idea", "other"])

export type FeedbackCategory = z.infer<typeof feedbackCategorySchema>

export const submitFeedbackRequestSchema = z.object({
  category: feedbackCategorySchema,
  message: z.string(),
  // Only meaningful for a signed-out sender; a signed-in submission is
  // tied to the account and the field is ignored.
  email: z.string().optional(),
})

export type SubmitFeedbackRequest = z.infer<typeof submitFeedbackRequestSchema>

export interface FeedbackView {
  readonly id: string
  readonly category: FeedbackCategory
  /** The sender's account email, or the address a signed-out sender typed. */
  readonly email: string | null
  readonly message: string
  readonly createdAt: string
}

export const feedbackViewSchema = z.object({
  id: z.string(),
  category: feedbackCategorySchema,
  email: z.string().nullable(),
  message: z.string(),
  createdAt: z.string(),
})

export type FeedbackListResponse = ListResponse<FeedbackView>

export const authResponseSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal("Bearer"),
  expiresIn: z.number(),
  user: userViewSchema,
})

/** The RFC 7807 problem body every API error response carries. */
export const problemBodySchema = z.object({
  type: z.string().optional(),
  title: z.string().optional(),
  status: z.number().optional(),
  detail: z.string().optional(),
  instance: z.string().optional(),
})

export type ProblemBody = z.infer<typeof problemBodySchema>

export interface CandleSeriesResponse {
  readonly symbolId: string
  readonly timeframe: string
  readonly candles: readonly Candle[]
}

export const candleSeriesResponseSchema = z.object({
  symbolId: z.string(),
  timeframe: z.string(),
  candles: z.array(candleSchema),
})

export const fundingRatePointSchema = z.object({
  timeMs: z.number(),
  rate: z.number(),
})

export type FundingRatePoint = z.infer<typeof fundingRatePointSchema>

export interface FundingHistoryResponse {
  readonly symbolId: string
  readonly points: readonly FundingRatePoint[]
}

export const fundingHistoryResponseSchema = z.object({
  symbolId: z.string(),
  points: z.array(fundingRatePointSchema),
})

export const fundingHistoryQuerySchema = z.object({
  sinceMs: z.coerce.number().int().nonnegative(),
  untilMs: z.coerce.number().int().positive(),
})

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

export interface StockFundamentalsResponse extends StockFundamentalsData {
  readonly symbolId: string
  readonly source: "yahoo"
  /** ISO timestamp of the server-side retrieval this block was built from. */
  readonly fetchedAt: string
}

export const stockFundamentalsResponseSchema = z.object({
  symbolId: z.string(),
  source: z.literal("yahoo"),
  fetchedAt: z.string(),
  currency: z.string().nullable(),
  price: z.number().nullable(),
  marketCap: z.number().nullable(),
  trailingPe: z.number().nullable(),
  epsTtm: z.number().nullable(),
  dividendYield: z.number().nullable(),
  fiftyTwoWeekHigh: z.number().nullable(),
  fiftyTwoWeekLow: z.number().nullable(),
  nextEarningsDate: z.string().nullable(),
})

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

export type StockScoreDimensionKey =
  | "valuation"
  | "growth"
  | "health"
  | "profitability"
  | "dividend"

export type StockScoreValueFormat = "multiple" | "percent" | "percentSigned" | "ratio" | "amount" | "perShare"

/** One scored check: the input value it ran on, formatted per `format`. */
export interface StockScoreCheckResult {
  readonly key: string
  readonly passed: boolean
  readonly value: number | null
  readonly format: StockScoreValueFormat
  /** A second printed number for pair checks (e.g. EPS TTM beside forward EPS). */
  readonly reference: number | null
  readonly referenceFormat: StockScoreValueFormat | null
}

export type StockScoreDimensionState = "scored" | "noDividend" | "noData"

export interface StockScoreDimensionResult {
  readonly key: StockScoreDimensionKey
  readonly state: StockScoreDimensionState
  readonly passed: number
  readonly run: number
  readonly checks: readonly StockScoreCheckResult[]
  readonly note: "financialSector" | "roeDistorted" | null
}

export interface StockScoreResult {
  readonly passed: number
  readonly run: number
  /** round(100 * passed / run): the aggregate line's shortcut, never a blend. */
  readonly index: number
  readonly dimensions: readonly StockScoreDimensionResult[]
}

export type AnalystConsensusLabel = "strongBuy" | "buy" | "hold" | "underperform" | "sell"

export interface AnalystConsensusResult {
  readonly opinions: number | null
  /** True below the minimum opinion count: the UI shows the gate line and nothing else. */
  readonly gated: boolean
  readonly recommendationMean: number | null
  readonly label: AnalystConsensusLabel | null
  readonly strongBuy: number | null
  readonly buy: number | null
  readonly hold: number | null
  readonly sell: number | null
  readonly strongSell: number | null
  readonly targetMeanPrice: number | null
  /** Mean target against the current price as a fraction (0.12 means 12% above). */
  readonly targetUpside: number | null
}

/** The simplified DCF element: separate from the score, never counted into it. */
export interface ModelValueResult {
  /** True when free cash flow per share is not positive: no model value exists. */
  readonly negativeFcf: boolean
  readonly fcfPerShare: number | null
  /** The growth rate the projection actually used, after capping. */
  readonly growthRate: number | null
  readonly valuePerShare: number | null
  /** Model value against the current price as a fraction (0.31 means 31% above). */
  readonly difference: number | null
}

export interface StockScoreResponse {
  readonly symbolId: string
  readonly source: "yahoo"
  readonly fetchedAt: string
  readonly currency: string | null
  readonly price: number | null
  /** Null when the symbol carries no financial data (ETFs, funds): no score block. */
  readonly score: StockScoreResult | null
  readonly analyst: AnalystConsensusResult | null
  readonly modelValue: ModelValueResult | null
}

const stockScoreCheckResultSchema = z.object({
  key: z.string(),
  passed: z.boolean(),
  value: z.number().nullable(),
  format: z.enum(["multiple", "percent", "percentSigned", "ratio", "amount", "perShare"]),
  reference: z.number().nullable(),
  referenceFormat: z
    .enum(["multiple", "percent", "percentSigned", "ratio", "amount", "perShare"])
    .nullable(),
})

const stockScoreDimensionResultSchema = z.object({
  key: z.enum(["valuation", "growth", "health", "profitability", "dividend"]),
  state: z.enum(["scored", "noDividend", "noData"]),
  passed: z.number(),
  run: z.number(),
  checks: z.array(stockScoreCheckResultSchema),
  note: z.enum(["financialSector", "roeDistorted"]).nullable(),
})

export const stockScoreResponseSchema = z.object({
  symbolId: z.string(),
  source: z.literal("yahoo"),
  fetchedAt: z.string(),
  currency: z.string().nullable(),
  price: z.number().nullable(),
  score: z
    .object({
      passed: z.number(),
      run: z.number(),
      index: z.number(),
      dimensions: z.array(stockScoreDimensionResultSchema),
    })
    .nullable(),
  analyst: z
    .object({
      opinions: z.number().nullable(),
      gated: z.boolean(),
      recommendationMean: z.number().nullable(),
      label: z.enum(["strongBuy", "buy", "hold", "underperform", "sell"]).nullable(),
      strongBuy: z.number().nullable(),
      buy: z.number().nullable(),
      hold: z.number().nullable(),
      sell: z.number().nullable(),
      strongSell: z.number().nullable(),
      targetMeanPrice: z.number().nullable(),
      targetUpside: z.number().nullable(),
    })
    .nullable(),
  modelValue: z
    .object({
      negativeFcf: z.boolean(),
      fcfPerShare: z.number().nullable(),
      growthRate: z.number().nullable(),
      valuePerShare: z.number().nullable(),
      difference: z.number().nullable(),
    })
    .nullable(),
})

/**
 * One insider transaction as the source reported it. The kind is the
 * adapter's reading of the source's own transaction text: only rows
 * the text plainly calls a purchase or a sale are classified, and
 * everything else (option exercises, grants, rows the source leaves
 * undescribed) stays "other" rather than being guessed into a side.
 */
export interface InsiderTransaction {
  readonly filerName: string
  readonly filerRelation: string | null
  /** ISO calendar date (yyyy-mm-dd) of the transaction. */
  readonly date: string
  readonly kind: "buy" | "sell" | "other"
  readonly shares: number | null
  /** Transaction value in the quote currency, when the source names one. */
  readonly value: number | null
  /** The source's own wording for the transaction, when it carries any. */
  readonly transactionText: string | null
}

/**
 * The insider net read over the trailing six months, counted from the
 * returned transactions only: classified buys against classified
 * sales, and the share balance between them (rows without a share
 * count enter the counts but not the balance).
 */
export interface InsiderNetSummary {
  readonly buyCount: number
  readonly sellCount: number
  readonly netShares: number
}

/** One institutional holder row from the source's quarterly filings. */
export interface InstitutionalHolder {
  readonly organization: string
  /** ISO calendar date (yyyy-mm-dd) of the filing this row comes from. */
  readonly reportDate: string
  readonly shares: number | null
  /** Stake as a fraction (0.0796 means 7.96% of shares outstanding). */
  readonly pctHeld: number | null
  /**
   * Change in the holder's position against its previous filing, as
   * a fraction (0.1372 means the position grew 13.72%), as the
   * source reports it; null when it reports none.
   */
  readonly pctChange: number | null
}

/**
 * The ownership payload as the adapter parsed it: every insider
 * transaction the source returned (the service, not the adapter,
 * decides how many the panel lists, because the six-month net read
 * counts the full returned set) plus the holder rows and the
 * breakdown figures.
 */
export interface StockOwnershipData {
  readonly currency: string | null
  readonly insiderTransactions: readonly InsiderTransaction[]
  readonly institutionalHolders: readonly InstitutionalHolder[]
  readonly institutionsPercentHeld: number | null
  readonly institutionsCount: number | null
}

export interface StockOwnershipResponse {
  readonly symbolId: string
  readonly source: "yahoo"
  readonly fetchedAt: string
  readonly currency: string | null
  /** The most recent insider transactions, newest first; empty when the source reports none. */
  readonly insiderTransactions: readonly InsiderTransaction[]
  /** Null when no classified buy or sale falls inside the trailing six months. */
  readonly insiderNet: InsiderNetSummary | null
  /** The top institutional holders, largest first; empty when the source reports none. */
  readonly institutionalHolders: readonly InstitutionalHolder[]
  /** Newest filing date among the holder rows: the as-of of the block, never today. */
  readonly holdersReportDate: string | null
  /** Institutions' combined stake as a fraction, when the source reports it. */
  readonly institutionsPercentHeld: number | null
  /** How many institutions the source counts for the symbol, when it reports one. */
  readonly institutionsCount: number | null
}

export const stockOwnershipResponseSchema = z.object({
  symbolId: z.string(),
  source: z.literal("yahoo"),
  fetchedAt: z.string(),
  currency: z.string().nullable(),
  insiderTransactions: z.array(
    z.object({
      filerName: z.string(),
      filerRelation: z.string().nullable(),
      date: z.string(),
      kind: z.enum(["buy", "sell", "other"]),
      shares: z.number().nullable(),
      value: z.number().nullable(),
      transactionText: z.string().nullable(),
    }),
  ),
  insiderNet: z
    .object({
      buyCount: z.number(),
      sellCount: z.number(),
      netShares: z.number(),
    })
    .nullable(),
  institutionalHolders: z.array(
    z.object({
      organization: z.string(),
      reportDate: z.string(),
      shares: z.number().nullable(),
      pctHeld: z.number().nullable(),
      pctChange: z.number().nullable(),
    }),
  ),
  holdersReportDate: z.string().nullable(),
  institutionsPercentHeld: z.number().nullable(),
  institutionsCount: z.number().nullable(),
})

export type FundingHistoryQuery = z.infer<typeof fundingHistoryQuerySchema>

export interface StreamSubscribeMessage {
  readonly type: "subscribe"
  readonly symbolId: string
  readonly timeframe: string
  // Absent means the native Bybit stream: subscriptions predate
  // per-exchange sources on this socket.
  readonly source?: CandleSource | undefined
}

export interface StreamUnsubscribeMessage {
  readonly type: "unsubscribe"
  readonly symbolId: string
  readonly timeframe: string
  readonly source?: CandleSource | undefined
}

export type StreamClientMessage = StreamSubscribeMessage | StreamUnsubscribeMessage

export const streamClientMessageSchema = z.union([
  z.object({
    type: z.literal("subscribe"),
    symbolId: z.string(),
    timeframe: z.string(),
    source: candleSourceSchema.optional(),
  }),
  z.object({
    type: z.literal("unsubscribe"),
    symbolId: z.string(),
    timeframe: z.string(),
    source: candleSourceSchema.optional(),
  }),
])

export function parseStreamClientMessage(value: unknown): StreamClientMessage | undefined {
  const parsed = streamClientMessageSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

/**
 * One page of a cursor-paginated list endpoint. `nextCursor` is the opaque
 * cursor for the following page (pass it back as `?cursor=`), or null when
 * this page is the last one.
 */
export interface ListResponse<T> {
  readonly data: readonly T[]
  readonly nextCursor: string | null
}

export function listResponseSchema<T>(itemSchema: z.ZodType<T>) {
  return z.object({ data: z.array(itemSchema), nextCursor: z.string().nullable() })
}

export const feedbackListResponseSchema = listResponseSchema(feedbackViewSchema)

export interface LayoutView {
  readonly id: string
  readonly name: string
  readonly state: LayoutState
  readonly createdAt: string
  readonly updatedAt: string
}

export const layoutViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  state: layoutStateSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type LayoutListResponse = ListResponse<LayoutView>

export const layoutListResponseSchema = listResponseSchema(layoutViewSchema)

export const saveLayoutRequestSchema = z.object({
  name: z.string(),
  state: layoutStateSchema,
})

// The public type keeps the readonly layout state (see LayoutState); the
// schema output is assignable to it, and the API reader is type-checked
// against it, so the two cannot drift.
export interface SaveLayoutRequest {
  readonly name: string
  readonly state: LayoutState
}

export interface DrawingsResponse {
  readonly layoutId: string
  readonly drawings: readonly Drawing[]
}

export const drawingsResponseSchema = z.object({
  layoutId: z.string(),
  drawings: z.array(drawingSchema),
})

export const saveDrawingsRequestSchema = drawingSetSchema

// The public type keeps the readonly drawings array (see DrawingSet); the
// schema output is assignable to it, and the API reader is type-checked
// against it, so the two cannot drift.
export interface SaveDrawingsRequest {
  readonly drawings: readonly Drawing[]
}

export interface WatchlistItemView {
  readonly id: string
  readonly symbolId: string
  readonly source: CandleSource
  readonly createdAt: string
}

export const watchlistItemViewSchema = z.object({
  id: z.string(),
  symbolId: z.string(),
  source: candleSourceSchema,
  createdAt: z.string(),
})

export type WatchlistResponse = ListResponse<WatchlistItemView>

export const watchlistResponseSchema = listResponseSchema(watchlistItemViewSchema)

export const addWatchlistItemRequestSchema = symbolRefSchema

export type AddWatchlistItemRequest = z.infer<typeof addWatchlistItemRequestSchema>

/** One symbol-search hit; `label` is the human-readable market/company name. */
export interface SymbolHit {
  readonly symbolId: string
  readonly source: CandleSource
  readonly label: string
  // The exchange's own name as CCXT reports it, set on hits from the
  // runtime exchange registry: the client's curated display-name map
  // covers the well-known sources, so a long-tail hit would otherwise
  // show its bare exchange id.
  readonly sourceName?: string | undefined
}

export interface SymbolSearchResponse {
  readonly results: readonly SymbolHit[]
}

export const symbolHitSchema = z.object({
  symbolId: z.string(),
  source: candleSourceSchema,
  label: z.string(),
  sourceName: z.string().optional(),
})

export const symbolSearchResponseSchema = z.object({
  results: z.array(symbolHitSchema),
})

export interface ScriptView {
  readonly id: string
  readonly name: string
  readonly source: string
  readonly createdAt: string
  readonly updatedAt: string
}

export const scriptViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  source: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type ScriptListResponse = ListResponse<ScriptView>

export const scriptListResponseSchema = listResponseSchema(scriptViewSchema)

export const saveScriptRequestSchema = z.object({
  name: z.string(),
  source: z.string(),
})

export type SaveScriptRequest = z.infer<typeof saveScriptRequestSchema>

export interface StreamCandleMessage {
  readonly type: "candle"
  readonly candle: Candle
}

export interface StreamErrorMessage {
  readonly type: "error"
  readonly detail: string
}

export type StreamServerMessage = StreamCandleMessage | StreamErrorMessage

export const streamServerMessageSchema = z.union([
  z.object({ type: z.literal("candle"), candle: candleSchema }),
  z.object({ type: z.literal("error"), detail: z.string() }),
])

export function parseStreamServerMessage(value: unknown): StreamServerMessage | undefined {
  const parsed = streamServerMessageSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export const alertConditionSchema = z.enum(["crosses_above", "crosses_below"])

export interface AlertView {
  readonly id: string
  readonly symbolId: string
  readonly timeframe: string
  readonly condition: AlertCondition
  readonly level: number
  readonly active: boolean
  readonly createdAt: string
  readonly lastTriggeredAt: string | null
}

export const alertViewSchema = z.object({
  id: z.string(),
  symbolId: z.string(),
  timeframe: z.string(),
  condition: alertConditionSchema,
  level: z.number(),
  active: z.boolean(),
  createdAt: z.string(),
  lastTriggeredAt: z.string().nullable(),
})

export type AlertListResponse = ListResponse<AlertView>

export const alertListResponseSchema = listResponseSchema(alertViewSchema)

export const createAlertRequestSchema = z.object({
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  timeframe: z.string(),
  condition: alertConditionSchema,
  level: z.number().positive().finite(),
})

export type CreateAlertRequest = z.infer<typeof createAlertRequestSchema>

export const updateAlertRequestSchema = z.object({
  active: z.boolean(),
})

export type UpdateAlertRequest = z.infer<typeof updateAlertRequestSchema>

export interface AlertTriggerView {
  readonly id: string
  readonly alertId: string
  readonly triggeredAt: string
  readonly price: number
}

export const alertTriggerViewSchema = z.object({
  id: z.string(),
  alertId: z.string(),
  triggeredAt: z.string(),
  price: z.number(),
})

export type AlertTriggerListResponse = ListResponse<AlertTriggerView>

export const alertTriggerListResponseSchema = listResponseSchema(alertTriggerViewSchema)

export interface ScriptAlertView {
  readonly id: string
  readonly scriptId: string
  readonly scriptName: string
  readonly symbolId: string
  readonly timeframe: string
  readonly conditionTitle: string
  readonly active: boolean
  readonly createdAt: string
  readonly lastTriggeredAt: string | null
}

export const scriptAlertViewSchema = z.object({
  id: z.string(),
  scriptId: z.string(),
  scriptName: z.string(),
  symbolId: z.string(),
  timeframe: z.string(),
  conditionTitle: z.string(),
  active: z.boolean(),
  createdAt: z.string(),
  lastTriggeredAt: z.string().nullable(),
})

export type ScriptAlertListResponse = ListResponse<ScriptAlertView>

export const scriptAlertListResponseSchema = listResponseSchema(scriptAlertViewSchema)

export const createScriptAlertRequestSchema = z.object({
  scriptId: z.string().regex(/^[0-9]+$/),
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  timeframe: z.string(),
  conditionTitle: z.string().min(1).max(200),
})

export type CreateScriptAlertRequest = z.infer<typeof createScriptAlertRequestSchema>

export interface ScriptAlertTriggerView {
  readonly id: string
  readonly alertId: string
  readonly barTimeMs: number
  readonly title: string
  readonly message: string
  readonly price: number
  readonly triggeredAt: string
}

export const scriptAlertTriggerViewSchema = z.object({
  id: z.string(),
  alertId: z.string(),
  barTimeMs: z.number(),
  title: z.string(),
  message: z.string(),
  price: z.number(),
  triggeredAt: z.string(),
})

export type ScriptAlertTriggerListResponse = ListResponse<ScriptAlertTriggerView>

export const scriptAlertTriggerListResponseSchema = listResponseSchema(scriptAlertTriggerViewSchema)

export interface ScriptAlertConditionView {
  readonly title: string
  readonly message: string
}

export const scriptAlertConditionViewSchema = z.object({
  title: z.string(),
  message: z.string(),
})

export interface ScriptAlertConditionsResponse {
  readonly conditions: readonly ScriptAlertConditionView[]
}

export const scriptAlertConditionsResponseSchema = z.object({
  conditions: z.array(scriptAlertConditionViewSchema),
})
