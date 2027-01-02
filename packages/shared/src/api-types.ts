import { z } from 'zod'

import {
  candleSchema,
  candleSourceSchema,
  SYMBOL_ID_PATTERN,
  symbolRefSchema,
} from './candle-schemas.js'

import { drawingSchema, drawingSetSchema } from './drawing.js'

import { layoutStateSchema } from './layout.js'

import { communityOutcomeSchema } from './community-outcome.js'

import { paramSetInputsSchema } from './param-set-inputs.js'

import { paramSetRunTypeSchema } from './param-set-run-type.js'

import { type StreamClientMessage } from './stream-client-message.type.js'
import { type StreamServerMessage } from './stream-server-message.type.js'

export const authRequestSchema = z.object({
  email: z.string(),
  password: z.string(),
})

export type AuthRequest = z.infer<typeof authRequestSchema>

export const userViewSchema = z.object({
  id: z.string(),
  email: z.string(),
  isAdmin: z.boolean(),
  communityBestOptOut: z.boolean(),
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

export const feedbackCategorySchema = z.enum(['bug', 'idea', 'other'])

export type FeedbackCategory = z.infer<typeof feedbackCategorySchema>

export const submitFeedbackRequestSchema = z.object({
  category: feedbackCategorySchema,
  message: z.string(),
  // Only meaningful for a signed-out sender; a signed-in submission is
  // tied to the account and the field is ignored.
  email: z.string().optional(),
})

export type SubmitFeedbackRequest = z.infer<typeof submitFeedbackRequestSchema>

export const feedbackViewSchema = z.object({
  id: z.string(),
  category: feedbackCategorySchema,
  email: z.string().nullable(),
  message: z.string(),
  createdAt: z.string(),
})

export const authResponseSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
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

export const fundingHistoryResponseSchema = z.object({
  symbolId: z.string(),
  points: z.array(fundingRatePointSchema),
})

export const fundingHistoryQuerySchema = z.object({
  sinceMs: z.coerce.number().int().nonnegative(),
  untilMs: z.coerce.number().int().positive(),
})

export const stockFundamentalsResponseSchema = z.object({
  symbolId: z.string(),
  source: z.literal('yahoo'),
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

const stockScoreCheckResultSchema = z.object({
  key: z.string(),
  passed: z.boolean(),
  value: z.number().nullable(),
  format: z.enum(['multiple', 'percent', 'percentSigned', 'ratio', 'amount', 'perShare']),
  reference: z.number().nullable(),
  referenceFormat: z
    .enum(['multiple', 'percent', 'percentSigned', 'ratio', 'amount', 'perShare'])
    .nullable(),
})

const stockScoreDimensionResultSchema = z.object({
  key: z.enum(['valuation', 'growth', 'health', 'profitability', 'dividend']),
  state: z.enum(['scored', 'noDividend', 'noData']),
  passed: z.number(),
  run: z.number(),
  checks: z.array(stockScoreCheckResultSchema),
  note: z.enum(['financialSector', 'roeDistorted']).nullable(),
})

export const stockScoreResponseSchema = z.object({
  symbolId: z.string(),
  source: z.literal('yahoo'),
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
      label: z.enum(['strongBuy', 'buy', 'hold', 'underperform', 'sell']).nullable(),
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

export const stockOwnershipResponseSchema = z.object({
  symbolId: z.string(),
  source: z.literal('yahoo'),
  fetchedAt: z.string(),
  currency: z.string().nullable(),
  insiderTransactions: z.array(
    z.object({
      filerName: z.string(),
      filerRelation: z.string().nullable(),
      date: z.string(),
      kind: z.enum(['buy', 'sell', 'other']),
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

export const streamClientMessageSchema = z.union([
  z.object({
    type: z.literal('subscribe'),
    symbolId: z.string(),
    timeframe: z.string(),
    source: candleSourceSchema.optional(),
  }),
  z.object({
    type: z.literal('unsubscribe'),
    symbolId: z.string(),
    timeframe: z.string(),
    source: candleSourceSchema.optional(),
  }),
])

export function parseStreamClientMessage(value: unknown): StreamClientMessage | undefined {
  const parsed = streamClientMessageSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export function listResponseSchema<T>(
  itemSchema: z.ZodType<T>,
): z.ZodType<{ data: T[]; nextCursor: string | null }> {
  return z.object({ data: z.array(itemSchema), nextCursor: z.string().nullable() })
}

export const feedbackListResponseSchema = listResponseSchema(feedbackViewSchema)

export const layoutViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  state: layoutStateSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const layoutListResponseSchema = listResponseSchema(layoutViewSchema)

export const saveLayoutRequestSchema = z.object({
  name: z.string(),
  state: layoutStateSchema,
})

export const drawingsResponseSchema = z.object({
  layoutId: z.string(),
  drawings: z.array(drawingSchema),
})

export const saveDrawingsRequestSchema = drawingSetSchema

export const watchlistItemViewSchema = z.object({
  id: z.string(),
  symbolId: z.string(),
  source: candleSourceSchema,
  createdAt: z.string(),
})

export const watchlistResponseSchema = listResponseSchema(watchlistItemViewSchema)

export const paramSetRunViewSchema = z.object({
  id: z.string(),
  scriptKey: z.string(),
  scriptTitle: z.string(),
  runType: paramSetRunTypeSchema,
  symbol: z.string(),
  timeframe: z.string(),
  scoreKind: z.enum(['stern', 'calmar']),
  score: z.number().nullable(),
  closedTrades: z.number().nullable(),
  inputs: paramSetInputsSchema,
  runAtMs: z.number(),
  // The Community Best outcome of this upload, present on the
  // record-run response only (a listed history entry carries none).
  communityOutcome: communityOutcomeSchema.optional(),
})

/** The public Community Best champion for one key, as the read
 * endpoint serves it (see community-best-view.interface.ts). */
export const communityBestViewSchema = z.object({
  scriptKey: z.string(),
  exchange: z.string(),
  symbolId: z.string(),
  timeframe: z.string(),
  inputs: paramSetInputsSchema,
  scoreKind: z.literal('stern'),
  score: z.number(),
  oosScore: z.number().nullable(),
  netProfitPct: z.number().nullable(),
  maxDrawdownPct: z.number().nullable(),
  closedTrades: z.number(),
  windowFirstBarMs: z.number(),
  windowLastBarMs: z.number(),
  barCount: z.number(),
  runType: paramSetRunTypeSchema,
  contributorCount: z.number(),
  challengeCount: z.number(),
  runAtMs: z.number(),
})

export const paramSetViewSchema = z.object({
  id: z.string(),
  scriptKey: z.string(),
  scriptTitle: z.string(),
  name: z.string(),
  symbol: z.string(),
  timeframe: z.string(),
  scoreKind: z.enum(['stern', 'calmar']),
  score: z.number().nullable(),
  closedTrades: z.number().nullable(),
  inputs: paramSetInputsSchema,
  runAtMs: z.number(),
})

export const paramSetsResponseSchema = z.object({
  runs: z.array(paramSetRunViewSchema),
  sets: z.array(paramSetViewSchema),
})

export const addWatchlistItemRequestSchema = symbolRefSchema

export type AddWatchlistItemRequest = z.infer<typeof addWatchlistItemRequestSchema>

export const symbolHitSchema = z.object({
  symbolId: z.string(),
  source: candleSourceSchema,
  label: z.string(),
  sourceName: z.string().optional(),
})

export const symbolSearchResponseSchema = z.object({
  results: z.array(symbolHitSchema),
})

export const scriptViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['indicator', 'strategy']).optional(),
  source: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const scriptListResponseSchema = listResponseSchema(scriptViewSchema)

export const saveScriptRequestSchema = z.object({
  name: z.string(),
  source: z.string(),
})

export type SaveScriptRequest = z.infer<typeof saveScriptRequestSchema>

export const streamServerMessageSchema = z.union([
  z.object({ type: z.literal('candle'), candle: candleSchema }),
  z.object({ type: z.literal('error'), detail: z.string() }),
])

export function parseStreamServerMessage(value: unknown): StreamServerMessage | undefined {
  const parsed = streamServerMessageSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export const alertConditionSchema = z.enum(['crosses_above', 'crosses_below'])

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

export const alertTriggerViewSchema = z.object({
  id: z.string(),
  alertId: z.string(),
  triggeredAt: z.string(),
  price: z.number(),
})

export const alertTriggerListResponseSchema = listResponseSchema(alertTriggerViewSchema)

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

export const scriptAlertListResponseSchema = listResponseSchema(scriptAlertViewSchema)

export const createScriptAlertRequestSchema = z.object({
  scriptId: z.string().regex(/^[0-9]+$/),
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  timeframe: z.string(),
  conditionTitle: z.string().min(1).max(200),
})

export type CreateScriptAlertRequest = z.infer<typeof createScriptAlertRequestSchema>

export const scriptAlertTriggerViewSchema = z.object({
  id: z.string(),
  alertId: z.string(),
  barTimeMs: z.number(),
  title: z.string(),
  message: z.string(),
  price: z.number(),
  triggeredAt: z.string(),
})

export const scriptAlertTriggerListResponseSchema = listResponseSchema(scriptAlertTriggerViewSchema)

export const scriptAlertConditionViewSchema = z.object({
  title: z.string(),
  message: z.string(),
})

export const scriptAlertConditionsResponseSchema = z.object({
  conditions: z.array(scriptAlertConditionViewSchema),
})
