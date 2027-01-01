// The projection carries values, not engine objects -- a point is a
// number, an OHLC tuple, a colour, or null (Pine `na`) -- so the whole
// result survives structured clone unchanged.
import { z } from 'zod'

import { type PineRunRequest } from './pine-run-request.interface.js'

import { type PineDebugRequest } from './pine-debug-request.interface.js'

import { type PineRunResult } from './pine-run-result.interface.js'

import { type PineDebugResult } from './pine-debug-result.interface.js'

export const PINE_PROTOCOL_VERSION = 1

export const MAX_SCRIPT_DRAWINGS = 500

/**
 * Log lines a run result carries. The engine retains a script's last
 * 10,000 messages; the wire and the console keep the most recent 1,000,
 * which is past what anyone reads in an editor panel, and the result
 * states the true total beside the cap.
 */
export const MAX_PINE_LOG_ENTRIES = 1000

export function toPineTimeframe(timeframe: string): string | undefined {
  switch (timeframe) {
    case '1m':
      return '1'
    case '3m':
      return '3'
    case '5m':
      return '5'
    case '15m':
      return '15'
    case '30m':
      return '30'
    case '1h':
      return '60'
    case '2h':
      return '120'
    case '3h':
      return '180'
    case '4h':
      return '240'
    case '6h':
      return '360'
    case '12h':
      return '720'
    case '1d':
      return 'D'
    case '1w':
      return 'W'
    case '1M':
      return 'M'
    default:
      return undefined
  }
}

export type PineInputValue = number | string | boolean

export const pinePropertyViewSchema = z.object({
  key: z.string(),
  title: z.string(),
  type: z.string(),
  current: z.union([z.number(), z.string(), z.boolean()]),
  declared: z.union([z.number(), z.string(), z.boolean()]),
  options: z.array(z.string()).optional(),
  unit: z.string().optional(),
  minval: z.number().optional(),
  group: z.string().optional(),
})

export type PinePoint =
  | { readonly value: number; readonly color?: string }
  | {
      readonly open: number
      readonly high: number
      readonly low: number
      readonly close: number
      readonly color?: string
    }
  | { readonly color: string }
  | null

export const pineTableCellViewSchema = z.object({
  column: z.number().int().nonnegative(),
  row: z.number().int().nonnegative(),
  text: z.string(),
  textColor: z.string().optional(),
  backgroundColor: z.string().optional(),
  textSize: z.string().optional(),
  textHAlign: z.string().optional(),
  textVAlign: z.string().optional(),
  tooltip: z.string().optional(),
  mergedEndColumn: z.number().int().nonnegative().optional(),
  mergedEndRow: z.number().int().nonnegative().optional(),
})

export const pineTableViewSchema = z.object({
  id: z.string(),
  position: z.string(),
  columns: z.number().int().nonnegative(),
  rows: z.number().int().nonnegative(),
  backgroundColor: z.string().optional(),
  borderColor: z.string().optional(),
  borderWidth: z.number().optional(),
  frameColor: z.string().optional(),
  frameWidth: z.number().optional(),
  textColor: z.string().optional(),
  textSize: z.string().optional(),
  cells: z.array(pineTableCellViewSchema),
})

// The wire schemas below mirror the run-result views above field for
// field. They exist for the one place a run result crosses a trust
// boundary as data: a published share snapshot, where the payload is
// validated on the way in and parsed back on the way out, and where a
// source field must be impossible to smuggle through.
export const pineCandleSchema = z.object({
  time: z.number(),
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  volume: z.number(),
})

export const pineMetaViewSchema = z.object({
  kind: z.enum(['study', 'indicator', 'strategy', 'library']),
  title: z.string(),
  overlay: z.boolean(),
})

export const pinePointSchema = z.union([
  z.object({ value: z.number(), color: z.string().optional() }),
  z.object({
    open: z.number(),
    high: z.number(),
    low: z.number(),
    close: z.number(),
    color: z.string().optional(),
  }),
  z.object({ color: z.string() }),
  z.null(),
])

export const pineSeriesViewSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.enum(['line', 'candle', 'marker', 'arrow', 'bgcolor', 'barcolor']),
  pane: z.enum(['main', 'sub']),
  color: z.string().optional(),
  style: z.string().optional(),
  linewidth: z.number().optional(),
  location: z.string().optional(),
  text: z.string().optional(),
  size: z.string().optional(),
  textColor: z.string().optional(),
  data: z.array(pinePointSchema).max(20_000),
})

export const pineFillViewSchema = z.object({
  plotId1: z.string(),
  plotId2: z.string(),
  color: z.string(),
  title: z.string(),
  colors: z.array(z.string().nullable()).optional(),
})

export const pineDrawingViewSchema = z.object({
  id: z.string(),
  kind: z.enum(['line', 'label', 'box', 'table', 'polyline', 'linefill']),
  bar: z.number(),
  props: z.record(z.string(), z.unknown()),
})

export const pineTradeViewSchema = z.object({
  id: z.string(),
  entryId: z.string().optional(),
  exitId: z.string().optional(),
  direction: z.enum(['long', 'short']),
  entryTimeMs: z.number(),
  entryPrice: z.number(),
  exitTimeMs: z.number(),
  exitPrice: z.number(),
  qty: z.number(),
  pnl: z.number(),
  entryBarIndex: z.number().optional(),
  exitBarIndex: z.number().optional(),
})

export const pineOpenPositionViewSchema = z.object({
  size: z.number(),
  avgPrice: z.number(),
  entryTimeMs: z.number().optional(),
  entryPrice: z.number().optional(),
})

export type PineWorkerRequest =
  | { readonly kind: 'run'; readonly id: number; readonly request: PineRunRequest }
  | { readonly kind: 'debug'; readonly id: number; readonly request: PineDebugRequest }

export type PineWorkerResponse =
  | { readonly kind: 'result'; readonly id: number; readonly result: PineRunResult }
  | { readonly kind: 'debug-result'; readonly id: number; readonly result: PineDebugResult }
  | { readonly kind: 'failure'; readonly id: number; readonly message: string }
