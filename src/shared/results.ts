// Result packages are the bridge between the research pipeline and the
// chart: a run arrives with everything needed to judge it (metrics,
// equity curve, every trade, parameters) and two honesty fields -- the
// fidelity label and the fill model -- are required, because a number
// without them is not comparable to any other number in this workspace.
import { z } from "zod"

import { candleSourceSchema, SYMBOL_ID_PATTERN } from "./candle.js"
import { drawingSchema, type Drawing } from "./drawing.js"
import { chartTypeSchema, MAX_PANES } from "./layout.js"

export const MAX_RESULT_TITLE_LENGTH = 120
export const MAX_RESULT_TRADES = 5_000
export const MAX_EQUITY_POINTS = 20_000
export const MAX_SERIES_POINTS = 20_000

export const runKindSchema = z.enum(["backtest", "forward", "test"])

export type RunKind = z.infer<typeof runKindSchema>

export const resultTradeSchema = z.object({
  id: z.string().max(64).optional(),
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  direction: z.enum(["long", "short"]),
  entryTimeMs: z.number().int().min(0),
  exitTimeMs: z.number().int().min(0),
  entryPrice: z.number(),
  exitPrice: z.number(),
  size: z.number().optional(),
  /** Trade outcome in R multiples; the house unit for comparing runs. */
  rMultiple: z.number().optional(),
  /** Money is carried as integer cents, never as a float amount. */
  pnlCents: z.number().int().optional(),
  exitReason: z.string().max(60).optional(),
})

export type ResultTrade = z.infer<typeof resultTradeSchema>

export const gateVariantMetricsSchema = z.looseObject({
  avgR: z.number().optional(),
  totalR: z.number().optional(),
  trades: z.number().optional(),
})

export type GateVariantMetrics = z.infer<typeof gateVariantMetricsSchema>

// A walk-forward run is only comparable across its gate variants, so the
// four readings travel as one named object instead of four loose keys a
// reader could mistake for independent runs.
export const gateVariantsSchema = z.object({
  ungated: gateVariantMetricsSchema.optional(),
  foldGated: gateVariantMetricsSchema.optional(),
  pairGated: gateVariantMetricsSchema.optional(),
  bothGated: gateVariantMetricsSchema.optional(),
})

export type GateVariants = z.infer<typeof gateVariantsSchema>

// Loose on purpose: the research pipeline adds metrics faster than this
// contract changes, and dropping an unknown metric on the floor would
// lose exactly the numbers a later audit asks for. The named fields are
// the headline block every report carries.
export const resultMetricsSchema = z.looseObject({
  trades: z.number().optional(),
  wins: z.number().optional(),
  losses: z.number().optional(),
  winRatePct: z.number().optional(),
  avgR: z.number().optional(),
  totalR: z.number().optional(),
  maxDrawdownR: z.number().optional(),
  calmar: z.number().optional(),
  profitFactor: z.number().optional(),
  medianR: z.number().optional(),
  avgRExTop5: z.number().optional(),
  avgRExBest: z.number().optional(),
  top5SharePct: z.number().optional(),
  medianHoldBars: z.number().optional(),
  totalCostSharePct: z.number().optional(),
  netAvgRAt2xCosts: z.number().optional(),
  gateVariants: gateVariantsSchema.optional(),
})

export type ResultMetrics = z.infer<typeof resultMetricsSchema>

export const resultParameterValueSchema = z.union([z.string(), z.number(), z.boolean()])

export const equityPointSchema = z.object({
  timeMs: z.number().int().min(0),
  value: z.number(),
})

export type EquityPoint = z.infer<typeof equityPointSchema>

export const equityUnitSchema = z.enum(["R", "cents"])

export type EquityUnit = z.infer<typeof equityUnitSchema>

export const pushResultRequestSchema = z.object({
  title: z.string().min(1).max(MAX_RESULT_TITLE_LENGTH),
  strategyName: z.string().min(1).max(MAX_RESULT_TITLE_LENGTH),
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  source: candleSourceSchema,
  timeframe: z.string().min(1).max(8),
  fidelityLabel: z.string().min(1).max(MAX_RESULT_TITLE_LENGTH),
  fillModel: z.string().min(1).max(60),
  /** The universe the run traded (e.g. "PIT-50"); absent on older packages. */
  universe: z.string().min(1).max(60).optional(),
  runKind: runKindSchema.default("backtest"),
  parameters: z.record(z.string(), resultParameterValueSchema).default({}),
  metrics: resultMetricsSchema,
  equityUnit: equityUnitSchema.default("R"),
  equityCurve: z.array(equityPointSchema).max(MAX_EQUITY_POINTS).default([]),
  trades: z.array(resultTradeSchema).max(MAX_RESULT_TRADES).default([]),
})

export type PushResultRequest = z.infer<typeof pushResultRequestSchema>

export interface ResultSummaryView {
  readonly id: string
  readonly title: string
  readonly strategyName: string
  readonly symbolId: string
  readonly source: z.infer<typeof candleSourceSchema>
  readonly timeframe: string
  readonly fidelityLabel: string
  readonly fillModel: string
  /** Null when the package predates the field; never backfilled. */
  readonly universe: string | null
  readonly runKind: RunKind
  readonly metrics: ResultMetrics
  readonly tradeCount: number
  readonly createdAt: string
}

export const resultSummaryViewSchema = z.object({
  id: z.string(),
  title: z.string(),
  strategyName: z.string(),
  symbolId: z.string(),
  source: candleSourceSchema,
  timeframe: z.string(),
  fidelityLabel: z.string(),
  fillModel: z.string(),
  universe: z.string().nullable(),
  runKind: runKindSchema,
  metrics: resultMetricsSchema,
  tradeCount: z.number(),
  createdAt: z.string(),
})

export interface ResultDetailView extends ResultSummaryView {
  readonly parameters: Readonly<Record<string, string | number | boolean>>
  readonly equityUnit: EquityUnit
  readonly equityCurve: readonly EquityPoint[]
  readonly trades: readonly ResultTrade[]
}

export const resultDetailViewSchema = resultSummaryViewSchema.extend({
  parameters: z.record(z.string(), resultParameterValueSchema),
  equityUnit: equityUnitSchema,
  equityCurve: z.array(equityPointSchema),
  trades: z.array(resultTradeSchema),
})

export const seriesPointSchema = z.object({
  timeMs: z.number().int().min(0),
  /** Null is a gap in the series, not a zero: the line breaks there. */
  value: z.number().nullable(),
})

export type SeriesPoint = z.infer<typeof seriesPointSchema>

const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/

export const seriesLineSchema = z.object({
  name: z.string().min(1).max(80),
  color: z.string().regex(COLOR_PATTERN).optional(),
  points: z.array(seriesPointSchema).min(1).max(MAX_SERIES_POINTS),
})

export type SeriesLine = z.infer<typeof seriesLineSchema>

export const seriesBandSchema = z.object({
  name: z.string().min(1).max(80),
  color: z.string().regex(COLOR_PATTERN).optional(),
  upper: z.array(seriesPointSchema).min(1).max(MAX_SERIES_POINTS),
  lower: z.array(seriesPointSchema).min(1).max(MAX_SERIES_POINTS),
})

export type SeriesBand = z.infer<typeof seriesBandSchema>

export const seriesMarkerSchema = z.object({
  timeMs: z.number().int().min(0),
  value: z.number().optional(),
  text: z.string().max(40).optional(),
  color: z.string().regex(COLOR_PATTERN).optional(),
  position: z.enum(["above", "below", "in"]).default("above"),
})

export type SeriesMarker = z.infer<typeof seriesMarkerSchema>

export const seriesPlacementSchema = z.enum(["overlay", "panel"])

export type SeriesPlacement = z.infer<typeof seriesPlacementSchema>

export const pushSeriesRequestSchema = z
  .object({
    title: z.string().min(1).max(MAX_RESULT_TITLE_LENGTH),
    symbolId: z.string().regex(SYMBOL_ID_PATTERN),
    source: candleSourceSchema,
    timeframe: z.string().min(1).max(8),
    placement: seriesPlacementSchema.default("overlay"),
    /** The result run this plot belongs to, when it belongs to one. */
    resultId: z.string().optional(),
    lines: z.array(seriesLineSchema).max(20).default([]),
    bands: z.array(seriesBandSchema).max(10).default([]),
    markers: z.array(seriesMarkerSchema).max(2_000).default([]),
  })
  .superRefine((plot, ctx) => {
    if (plot.lines.length === 0 && plot.bands.length === 0 && plot.markers.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "A series plot needs at least one line, band or marker.",
        path: ["lines"],
      })
    }
  })

export type PushSeriesRequest = z.infer<typeof pushSeriesRequestSchema>

export interface SeriesPlotView {
  readonly id: string
  readonly resultId: string | null
  readonly title: string
  readonly symbolId: string
  readonly source: z.infer<typeof candleSourceSchema>
  readonly timeframe: string
  readonly placement: SeriesPlacement
  readonly lines: readonly SeriesLine[]
  readonly bands: readonly SeriesBand[]
  readonly markers: readonly SeriesMarker[]
  readonly createdAt: string
}

export const seriesPlotViewSchema = z.object({
  id: z.string(),
  resultId: z.string().nullable(),
  title: z.string(),
  symbolId: z.string(),
  source: candleSourceSchema,
  timeframe: z.string(),
  placement: seriesPlacementSchema,
  lines: z.array(seriesLineSchema),
  bands: z.array(seriesBandSchema),
  markers: z.array(seriesMarkerSchema),
  createdAt: z.string(),
})

export const openChartRequestSchema = z.object({
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  source: candleSourceSchema,
  timeframe: z.string().min(1).max(8),
})

export type OpenChartRequest = z.infer<typeof openChartRequestSchema>

export interface PendingViewView extends OpenChartRequest {
  readonly id: string
  readonly createdAt: string
}

export const pendingViewViewSchema = z.object({
  id: z.string(),
  symbolId: z.string(),
  source: candleSourceSchema,
  timeframe: z.string(),
  createdAt: z.string(),
})

export const consumePendingViewRequestSchema = z.object({
  id: z.string(),
})

export const addDrawingRequestSchema = z.object({
  layoutId: z.string(),
  drawing: drawingSchema,
})

export interface AddDrawingRequest {
  readonly layoutId: string
  readonly drawing: Drawing
}

export const createApiTokenRequestSchema = z.object({
  name: z.string().min(1).max(60),
})

export type CreateApiTokenRequest = z.infer<typeof createApiTokenRequestSchema>

export interface ApiTokenView {
  readonly id: string
  readonly name: string
  readonly createdAt: string
  readonly lastUsedAt: string | null
  readonly revokedAt: string | null
}

export const apiTokenViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
})

/** The plaintext token exists exactly once: in this creation response. */
export interface CreateApiTokenResponse extends ApiTokenView {
  readonly token: string
}

export const createApiTokenResponseSchema = apiTokenViewSchema.extend({
  token: z.string(),
})

// Layout management is the one place the MCP surface writes the user's
// own workspace structure. It writes through the same layout state the
// UI saves (see layout.ts): a layout is a name plus up to MAX_PANES
// panes, and a pane carries at most one applied study, so a study is
// identified by its pane index -- the study id in these views is the
// pane index as a string. Deleting a layout is not offered here at
// all; that stays a session-only UI act, like deleting a result.

export const mcpLayoutPaneSpecSchema = z.object({
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  source: candleSourceSchema,
  timeframe: z.string().min(1).max(8),
  chartType: chartTypeSchema.default("candles"),
})

export type McpLayoutPaneSpec = z.infer<typeof mcpLayoutPaneSpecSchema>

export const createMcpLayoutRequestSchema = z.object({
  name: z.string().min(1).max(60),
  panes: z.array(mcpLayoutPaneSpecSchema).min(1).max(MAX_PANES),
})

export type CreateMcpLayoutRequest = z.infer<typeof createMcpLayoutRequestSchema>

export const inputOverrideValueSchema = z.union([z.number(), z.string(), z.boolean()])

export type InputOverrideValue = z.infer<typeof inputOverrideValueSchema>

export const addIndicatorRequestSchema = z
  .object({
    layoutId: z.string().min(1),
    paneIndex: z
      .number()
      .int()
      .min(0)
      .max(MAX_PANES - 1),
    scriptId: z.string().min(1).optional(),
    scriptName: z.string().min(1).max(60).optional(),
    inputs: z.record(z.string(), inputOverrideValueSchema).optional(),
  })
  .superRefine((request, ctx) => {
    if ((request.scriptId === undefined) === (request.scriptName === undefined)) {
      ctx.addIssue({
        code: "custom",
        message: "Pass exactly one of scriptId or scriptName.",
        path: ["scriptId"],
      })
    }
  })

export type AddIndicatorRequest = z.infer<typeof addIndicatorRequestSchema>

export const removeIndicatorRequestSchema = z.object({
  layoutId: z.string().min(1),
  studyId: z.string().min(1),
})

export type RemoveIndicatorRequest = z.infer<typeof removeIndicatorRequestSchema>

export const setPaneSymbolRequestSchema = z.object({
  layoutId: z.string().min(1),
  paneIndex: z
    .number()
    .int()
    .min(0)
    .max(MAX_PANES - 1),
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  source: candleSourceSchema,
  timeframe: z.string().min(1).max(8),
})

export type SetPaneSymbolRequest = z.infer<typeof setPaneSymbolRequestSchema>

/**
 * One input a script declares, as the engine reports it at compile
 * time. `currentValue` is the value in force for the study: the stored
 * override where one exists, the script default otherwise.
 */
export interface DeclaredInputView {
  readonly id: string
  readonly title: string
  readonly type: string
  readonly defaultValue: InputOverrideValue
  readonly currentValue: InputOverrideValue
  readonly minval?: number
  readonly maxval?: number
  readonly step?: number
  readonly options?: readonly InputOverrideValue[]
  readonly tooltip?: string
  readonly group?: string
}

export const declaredInputViewSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string(),
  defaultValue: inputOverrideValueSchema,
  currentValue: inputOverrideValueSchema,
  minval: z.number().optional(),
  maxval: z.number().optional(),
  step: z.number().optional(),
  options: z.array(inputOverrideValueSchema).optional(),
  tooltip: z.string().optional(),
  group: z.string().optional(),
})

export interface McpStudyView {
  /** The study instance id: stable per applied instance, unique per pane. */
  readonly id: string
  readonly name: string
  readonly scriptId: string | null
  /** From the script's own declaration; null when the source no longer compiles. */
  readonly placement: "overlay" | "panel" | null
  readonly inputs: Readonly<Record<string, InputOverrideValue>>
  readonly declaredInputs: readonly DeclaredInputView[]
  /** Set when the stored source failed to compile during analysis. */
  readonly analysisError?: string
}

export const mcpStudyViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  scriptId: z.string().nullable(),
  placement: z.enum(["overlay", "panel"]).nullable(),
  inputs: z.record(z.string(), inputOverrideValueSchema),
  declaredInputs: z.array(declaredInputViewSchema),
  analysisError: z.string().optional(),
})

export interface McpPaneView {
  readonly index: number
  readonly symbolId: string
  readonly source: z.infer<typeof candleSourceSchema>
  readonly timeframe: string
  readonly chartType: z.infer<typeof chartTypeSchema>
  /** Every study instance applied to the pane, in stored order. */
  readonly studies: readonly McpStudyView[]
}

export const mcpPaneViewSchema = z.object({
  index: z.number().int().min(0),
  symbolId: z.string(),
  source: candleSourceSchema,
  timeframe: z.string(),
  chartType: chartTypeSchema,
  studies: z.array(mcpStudyViewSchema),
})

export interface McpLayoutDetailView {
  readonly id: string
  readonly name: string
  readonly panes: readonly McpPaneView[]
  readonly createdAt: string
  readonly updatedAt: string
}

export const mcpLayoutDetailViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  panes: z.array(mcpPaneViewSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export interface McpLayoutSummaryView {
  readonly id: string
  readonly name: string
  readonly paneCount: number
  readonly createdAt: string
  readonly updatedAt: string
}

export const mcpLayoutSummaryViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  paneCount: z.number().int().min(0),
  createdAt: z.string(),
  updatedAt: z.string(),
})
