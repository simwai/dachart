import { z } from 'zod'

import { candleSourceSchema, SYMBOL_ID_PATTERN } from './candle-schemas.js'
import { testerPropertiesSchema } from './tester-properties.js'

/**
 * Paper trading's wire contract and launch constants, shared by the
 * paper service (which enforces them) and the web client (which
 * renders them). The caps are capacity caps: they protect a shared
 * server, apply identically to everyone, and are raised by adding
 * capacity, never by payment.
 */
export const MAX_RUNNING_PAPER_INSTANCES_PER_USER = 5
export const MAX_PAPER_INSTANCES_PER_USER = 25
export const MAX_RUNNING_PAPER_INSTANCES_GLOBAL = 200

/** 1m is excluded at launch: its evaluation rate is 15–60x the others
 * and the bar-close burst cost is unproven until the benchmark speaks. */
export const PAPER_TIMEFRAMES: readonly string[] = ['15m', '1h', '4h', '1d']

/** Closed bars loaded per evaluation; the instance's booked history
 * lives in the ledger, so the window only bounds indicator warmup. */
export const PAPER_WARMUP_BARS = 1000

/** A run slower than this fails its evaluation and stalls its own
 * group instead of the service. */
export const PAPER_MAX_RUN_MS = 10_000

export const PAPER_INSTANCE_STATUSES = [
  'running',
  'paused',
  'stopping',
  'stopped',
  'error',
] as const
export type PaperInstanceStatus = (typeof PAPER_INSTANCE_STATUSES)[number]

export const paperPositionSchema = z.object({
  direction: z.enum(['long', 'short']),
  qty: z.number(),
  avgPrice: z.number(),
  entryTimeMs: z.number(),
  entryBarMs: z.number(),
})
export type PaperPosition = z.infer<typeof paperPositionSchema>

export const paperInstanceViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  scriptId: z.string(),
  scriptName: z.string(),
  symbolId: z.string(),
  source: z.string(),
  timeframe: z.string(),
  status: z.enum(PAPER_INSTANCE_STATUSES),
  capital: z.number(),
  currency: z.string(),
  cash: z.number(),
  equity: z.number(),
  netPnl: z.number(),
  tradeCount: z.number(),
  fundingTotal: z.number().nullable(),
  fundingIncomplete: z.boolean(),
  position: paperPositionSchema.nullable(),
  // What the strategy itself would hold right now, shown as context:
  // an instance never adopts a position that opened before it started.
  strategyPosition: paperPositionSchema.nullable(),
  lastEvaluatedBarMs: z.number().nullable(),
  lastEvaluatedAt: z.string().nullable(),
  behind: z.boolean(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  stoppedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  equityCurve: z.array(z.object({ timeMs: z.number(), equity: z.number() })),
})
export type PaperInstanceView = z.infer<typeof paperInstanceViewSchema>

export const paperAggregatesSchema = z.object({
  totalEquity: z.number(),
  totalCapital: z.number(),
  netPnl: z.number(),
  runningCount: z.number(),
  instanceCount: z.number(),
  equityCurve: z.array(z.object({ timeMs: z.number(), equity: z.number() })),
})
export type PaperAggregates = z.infer<typeof paperAggregatesSchema>

export const paperListResponseSchema = z.object({
  data: z.array(paperInstanceViewSchema),
  aggregates: paperAggregatesSchema,
  service: z.object({
    status: z.enum(['running', 'interrupted']),
    sinceMs: z.number().nullable(),
  }),
})
export type PaperListResponse = z.infer<typeof paperListResponseSchema>

export const paperTradeViewSchema = z.object({
  id: z.string(),
  engineTradeId: z.string(),
  direction: z.enum(['long', 'short']),
  entryTimeMs: z.number(),
  exitTimeMs: z.number(),
  entryPrice: z.number(),
  exitPrice: z.number(),
  qty: z.number(),
  pnl: z.number(),
  feeTotal: z.number().nullable(),
  fundingTotal: z.number().nullable(),
})
export type PaperTradeView = z.infer<typeof paperTradeViewSchema>

export const paperFundingViewSchema = z.object({
  id: z.string(),
  settledAtMs: z.number(),
  rate: z.number(),
  price: z.number(),
  amount: z.number().nullable(),
})
export type PaperFundingView = z.infer<typeof paperFundingViewSchema>

export const paperEventViewSchema = z.object({
  id: z.string(),
  type: z.enum([
    'created',
    'started',
    'paused',
    'resumed',
    'stopping',
    'stopped',
    'replayed',
    'gap',
    'funding-uncovered',
    'intent-rejected',
    'reconciled',
    'error',
  ]),
  detail: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
})
export type PaperEventView = z.infer<typeof paperEventViewSchema>

export const paperDetailResponseSchema = z.object({
  instance: paperInstanceViewSchema,
  effectiveProperties: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      current: z.union([z.number(), z.string(), z.boolean()]),
    }),
  ),
  // The detail view's equity page: the full booked curve, where the
  // list view's curve is a 60-point thumbnail of the same rows.
  equity: z.array(z.object({ timeMs: z.number(), equity: z.number() })),
  trades: z.array(paperTradeViewSchema),
  funding: z.array(paperFundingViewSchema),
  events: z.array(paperEventViewSchema),
})
export type PaperDetailResponse = z.infer<typeof paperDetailResponseSchema>

const paperInputValueSchema = z.union([z.number().finite(), z.string().max(500), z.boolean()])

export const createPaperInstanceRequestSchema = z.object({
  scriptId: z.string().regex(/^[0-9]+$/),
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  source: candleSourceSchema,
  timeframe: z.string(),
  inputs: z.record(z.string(), paperInputValueSchema).optional(),
  properties: testerPropertiesSchema.optional(),
})
export type CreatePaperInstanceRequest = z.infer<typeof createPaperInstanceRequestSchema>

export const updatePaperInstanceRequestSchema = z.object({
  inputs: z.record(z.string(), paperInputValueSchema).optional(),
  properties: testerPropertiesSchema.optional(),
})
export type UpdatePaperInstanceRequest = z.infer<typeof updatePaperInstanceRequestSchema>
