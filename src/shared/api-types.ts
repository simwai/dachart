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
