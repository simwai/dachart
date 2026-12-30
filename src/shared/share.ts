import { z } from "zod"

import { candleSourceSchema, SYMBOL_ID_PATTERN } from "./candle.js"
import { drawingSchema } from "./drawing.js"
import { chartTypeSchema, MAX_PANES, paneScaleSchema } from "./layout.js"
import { testerPropertiesSchema } from "./tester-properties.js"
import { testerRangeSelectionSchema } from "./tester-range.js"
import { wfoConfigSchema, wfoResultSummarySchema } from "./wfo.js"
import {
  pineCandleSchema,
  pineDrawingViewSchema,
  pineFillViewSchema,
  pineMetaViewSchema,
  pineOpenPositionViewSchema,
  pinePropertyViewSchema,
  pineSeriesViewSchema,
  pineTableViewSchema,
  pineTradeViewSchema,
} from "./pine.js"

// A share snapshot is the only form in which a layout's studies may
// leave the owner's client for an audience without an account: it
// carries the outputs a run produced (series, fills, drawings,
// tables, trades) and the bars they were computed on, and it has no
// field that could hold a script's source. The schemas are the
// enforcement: an unknown key is stripped on parse, so even a
// hand-crafted publish body cannot smuggle source text into storage.

export const publishedStudyInputSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string(),
  currentValue: z.union([z.number(), z.string(), z.boolean()]),
})

export type PublishedStudyInput = z.infer<typeof publishedStudyInputSchema>

export const publishedStudySchema = z.object({
  instanceId: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  meta: pineMetaViewSchema.optional(),
  declaredScale: z.enum(["left", "right", "none"]).optional(),
  showOrderLabels: z.boolean().optional(),
  // The tester window the owner measured this study over, so the
  // shared view clips its markers to the same window and labels it.
  testerRange: testerRangeSelectionSchema.optional(),
  // The property overrides the owner's instance ran with, and the
  // effective property rows of that run, so a shared result states
  // the capital and cost basis it was measured on. Both optional:
  // snapshots published before properties existed carry neither.
  testerProperties: testerPropertiesSchema.optional(),
  // The walk-forward config and its headline summary travel like the
  // range and properties do; the fold record never leaves the
  // computing device, so a snapshot carries nothing more than this.
  wfoConfig: wfoConfigSchema.optional(),
  wfoResultSummary: wfoResultSummarySchema.optional(),
  properties: z.array(pinePropertyViewSchema).max(16).optional(),
  inputs: z.array(publishedStudyInputSchema).max(128),
  series: z.array(pineSeriesViewSchema).max(64),
  fills: z.array(pineFillViewSchema).max(64),
  drawings: z.array(pineDrawingViewSchema).max(500),
  tables: z.array(pineTableViewSchema).max(32),
  trades: z.array(pineTradeViewSchema).max(5_000),
  openPosition: pineOpenPositionViewSchema.optional(),
  candles: z.array(pineCandleSchema).max(20_000),
})

export type PublishedStudy = z.infer<typeof publishedStudySchema>

export const publishedPaneSchema = z.object({
  symbolId: z.string().regex(SYMBOL_ID_PATTERN),
  source: candleSourceSchema,
  timeframe: z.string().min(1).max(8),
  chartType: chartTypeSchema,
  scale: paneScaleSchema.optional(),
  stackOrder: z.array(z.string().min(1).max(64)).max(16).optional(),
  subPaneFirst: z.boolean().optional(),
  studies: z.array(publishedStudySchema).max(64),
})

export type PublishedPane = z.infer<typeof publishedPaneSchema>

export const publishShareSnapshotRequestSchema = z.object({
  panes: z.array(publishedPaneSchema).min(1).max(MAX_PANES),
})

export type PublishShareSnapshotRequest = z.infer<typeof publishShareSnapshotRequestSchema>

export const publishShareSnapshotResponseSchema = z.object({
  publishedAt: z.string(),
})

export interface ShareView {
  readonly layoutName: string
  readonly publishedAt: string
  readonly panes: readonly PublishedPane[]
  readonly drawings: readonly z.infer<typeof drawingSchema>[]
}

export const shareViewSchema = z.object({
  layoutName: z.string(),
  publishedAt: z.string(),
  panes: z.array(publishedPaneSchema),
  drawings: z.array(drawingSchema),
})

// Only the token's hash is stored, so a link's URL can be shown
// exactly once, at creation — the same discipline as API tokens. In
// lists the url is null and the row reports creation and revocation
// state instead.
export interface ShareLinkView {
  readonly id: string
  readonly url: string | null
  readonly createdAt: string
  readonly revokedAt: string | null
}

export const shareLinkViewSchema = z.object({
  id: z.string(),
  url: z.string().nullable(),
  createdAt: z.string(),
  revokedAt: z.string().nullable(),
})

export const shareLinkListResponseSchema = z.object({
  data: z.array(shareLinkViewSchema),
})

export type ShareLinkListResponse = z.infer<typeof shareLinkListResponseSchema>

export const shareTokenSchema = z.string().regex(/^dcs_[A-Za-z0-9_-]{16,}$/)

/**
 * The base a share URL is built on: the configured public base when
 * one is set, otherwise the origin the request itself arrived from
 * (the browser's Origin header, which names the web origin the user
 * is looking at), otherwise the forwarded scheme and host. Nothing is
 * hardcoded, so the same build works behind a tunnel, on a subdomain,
 * or on the production domain unchanged.
 */
export function resolveShareBaseUrl(input: {
  readonly publicBaseUrl?: string | undefined
  readonly origin?: string | undefined
  readonly forwardedProto?: string | undefined
  readonly host?: string | undefined
}): string | undefined {
  if (input.publicBaseUrl !== undefined && input.publicBaseUrl.trim() !== "") {
    return input.publicBaseUrl.replace(/\/+$/, "")
  }
  if (input.origin !== undefined && input.origin !== "" && input.origin !== "null") {
    return input.origin.replace(/\/+$/, "")
  }
  if (input.host !== undefined && input.host !== "") {
    const proto = input.forwardedProto?.split(",")[0]?.trim() || "http"
    return `${proto}://${input.host}`
  }
  return undefined
}

export function shareUrlFor(baseUrl: string, token: string): string {
  return `${baseUrl}/share/${token}`
}

// Script access is two separate grants, never one: a usage grant lets
// an account run a script and see its plots, a source grant is the
// only grant that also entitles the account to read the source. The
// owner always holds source access to their own scripts; an anonymous
// share visitor holds neither grant by construction.
export const scriptGrantLevelSchema = z.enum(["usage", "source"])

export type ScriptGrantLevel = z.infer<typeof scriptGrantLevelSchema>

export type ScriptAccessLevel = ScriptGrantLevel | "none"

export interface ScriptGrantView {
  readonly id: string
  readonly scriptId: string
  readonly granteeUserId: string
  readonly granteeEmail: string
  readonly level: ScriptGrantLevel
  readonly createdAt: string
  readonly revokedAt: string | null
}

export const scriptGrantViewSchema = z.object({
  id: z.string(),
  scriptId: z.string(),
  granteeUserId: z.string(),
  granteeEmail: z.string(),
  level: scriptGrantLevelSchema,
  createdAt: z.string(),
  revokedAt: z.string().nullable(),
})

export const scriptGrantListResponseSchema = z.object({
  data: z.array(scriptGrantViewSchema),
})

export const createScriptGrantRequestSchema = z.object({
  granteeEmail: z.string().min(3).max(254),
  level: scriptGrantLevelSchema,
})

export type CreateScriptGrantRequest = z.infer<typeof createScriptGrantRequestSchema>

export const scriptAccessResponseSchema = z.object({
  level: z.enum(["usage", "source", "none"]),
})

export interface ScriptAccessResponse {
  readonly level: ScriptAccessLevel
}
