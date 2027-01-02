import { z } from 'zod'

import { candleSourceSchema, SYMBOL_ID_PATTERN } from './candle-schemas.js'
import { CRYPTO_TIMEFRAMES, STOCK_TIMEFRAME, STOCK_TIMEFRAMES } from './candle-helpers.js'

import { testerPropertiesSchema } from './tester-properties.js'

import { testerRangeSelectionSchema } from './tester-range.js'

import { wfoConfigSchema, wfoResultSummarySchema } from './wfo.js'

import { type LayoutState } from './layout-state.interface.js'

export const MAX_PANES = 4

/**
 * TradingView's stacked-pane limit, enforced identically by the UI
 * and the MCP surface: at most this many non-overlay (panel) studies
 * per chart pane; overlay studies are not counted.
 */
export const MAX_INDICATOR_PANES = 6

export const chartTypeSchema = z.enum(['candles', 'heikin-ashi', 'renko'])

export type ChartType = z.infer<typeof chartTypeSchema>

// The selectable chart types in menu order, derived from the schema
// so a new series type joins every chart-type menu by extending the
// enum alone.
export const CHART_TYPES: readonly ChartType[] = chartTypeSchema.options

// The study applied to a pane, persisted with the layout so it is
// restored on load and swapped with the layout: the script source is
// the ground truth (it also covers samples and unsaved drafts), and
// inputs holds only the overrides the run actually used.
export const paneStudySchema = z.object({
  name: z.string(),
  source: z.string(),
  scriptId: z.string().optional(),
  inputs: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).optional(),
})

export type PaneStudy = z.infer<typeof paneStudySchema>

/**
 * One applied study instance on a pane. A pane holds any number of
 * instances -- including the same script twice -- so each carries a
 * stable id that names it for removal, settings and reordering. The id
 * is optional on the wire so layouts written before instances existed
 * still parse; readers resolve a missing id through studiesOfPane.
 * `overlay` records the placement the script declared when it was
 * applied (learned from its run), which is what the indicator-pane
 * cap counts; absent means "not yet learned" and counts as a panel
 * study, the conservative reading.
 */
export const paneStudyInstanceSchema = paneStudySchema.extend({
  id: z.string().min(1).max(64).optional(),
  overlay: z.boolean().optional(),
  // Eye-hidden from the study's legend: the instance stays on the
  // pane (its run, settings and place in the layout all survive),
  // but it draws nothing — no plots, drawings or markers — and the
  // Strategy Tester leaves it out of its strategies. Absent means
  // visible; only an explicit true hides, so layouts written before
  // the toggle existed load fully visible.
  hidden: z.boolean().optional(),
  // Trade markers hidden from this strategy instance's legend: the
  // study still runs and draws its plots, and the Strategy Tester
  // still lists every trade — only the entry/exit glyphs and tags
  // on the main chart are suppressed, because on a busy chart they
  // bury the plots they annotate. Absent means visible; only an
  // explicit true hides, so layouts written before the toggle
  // existed load with their markers showing.
  hideMarkers: z.boolean().optional(),
  // The long-exit tags on this strategy instance's markers ("Close
  // Long (…)" above the bars). They are the chart's busiest text, so
  // they are off unless the reader turns them on (Simon's call,
  // 2026-12-31) — the opposite default of hideMarkers above: absence
  // means OFF, and only an explicit true shows them. The long-exit
  // glyphs themselves, the entry tags and the short-exit tags are
  // unaffected; this flag governs the one tag family only.
  showLongExitLabels: z.boolean().optional(),
  // The exit tags as a family, both directions (Simon, 2027-01-02):
  // the legend's exit-labels toggle writes THIS flag, and it governs
  // the long and the short close tags alike. The per-side flag above
  // could only ever clear the long tags — the short ones stayed on
  // the chart as orphans after a "remove labels" press. Absence
  // means OFF (the 2026-12-31 default: exit tags are opt-in), and
  // the effective state falls back to the legacy per-side flag for
  // layouts written before this one existed.
  showAllExitLabels: z.boolean().optional(),
  // The Strategy Tester window this instance is measured over. It
  // lives on the instance because it is a property of how this
  // strategy is read, not of the pane; absent means the full range.
  testerRange: testerRangeSelectionSchema.optional(),
  // The Strategy Tester property overrides this instance runs with
  // (capital, order size, commission, slippage). They live on the
  // instance for the same reason the range does: two charts running
  // the same script at different capital are different measurements.
  // Absent means no overrides, i.e. the script's declared values.
  testerProperties: testerPropertiesSchema.optional(),
  // The walk-forward configuration this instance is measured with,
  // persisted like the range and properties. The full result record
  // stays in the computing device's IndexedDB; the layout carries
  // only the config and the headline summary below.
  wfoConfig: wfoConfigSchema.optional(),
  wfoResultSummary: wfoResultSummarySchema.optional(),
})

export type PaneStudyInstance = z.infer<typeof paneStudyInstanceSchema>

/** The id a pre-instance (singular `study`) pane's one study answers to. */
export const LEGACY_STUDY_ID = 'legacy'

/**
 * The pane's study instances in stored order, with ids guaranteed:
 * the `studies` list when present, otherwise the legacy singular
 * `study` as a one-element list. Pure read -- the write-back that
 * retires the singular shape happens in the layout store / MCP
 * service when the pane is next saved.
 */
export function studiesOfPane(pane: PaneState): readonly PaneStudyInstance[] {
  if (pane.studies !== undefined) {
    return resolveStudyIds(pane.studies)
  }
  if (pane.study !== undefined) {
    return [{ ...pane.study, id: LEGACY_STUDY_ID }]
  }
  return []
}

/**
 * Stamp every entry with the id it answers to. Entries that carry an
 * id keep it; id-less entries take the legacy fallback for the first
 * of them and a name suffix for the next, and any further namesakes
 * (or a collision with an id another entry already carries) get a
 * counter suffix. The resolved ids must be unique per entry: removal
 * and applied results key on them, so two entries resolving to one
 * id would make deleting one study delete its namesakes with it.
 */
function resolveStudyIds(studies: readonly PaneStudyInstance[]): readonly PaneStudyInstance[] {
  const usedIds = new Set(studies.flatMap((study) => (study.id !== undefined ? [study.id] : [])))
  return studies.map((study) => {
    if (study.id !== undefined) {
      return study
    }
    let id = LEGACY_STUDY_ID
    if (usedIds.has(id)) {
      id = `${LEGACY_STUDY_ID}-${study.name}`
    }
    let counter = 2
    while (usedIds.has(id)) {
      id = `${LEGACY_STUDY_ID}-${study.name}-${counter}`
      counter += 1
    }
    usedIds.add(id)
    return { ...study, id }
  })
}

/** Panel (non-overlay) studies are the ones the sub-pane cap counts. */
export function panelStudyCount(studies: readonly PaneStudyInstance[]): number {
  return studies.filter((study) => study.overlay !== true).length
}

/**
 * The instance list with one instance removed, as fresh objects: a
 * removal writes the survivors back into the layout, whose stored
 * entries are readonly, so they are copied rather than shared. The
 * list is resolved through the same unique-id assignment studiesOfPane
 * applies, so removing one id-less entry removes exactly that entry —
 * filtering on the bare legacy fallback would match every id-less
 * entry at once and delete them all.
 */
export function studiesWithoutInstance(
  studies: readonly PaneStudyInstance[],
  instanceId: string,
): PaneStudyInstance[] {
  return resolveStudyIds(studies)
    .filter((study) => study.id !== instanceId)
    .map((study) => ({ ...study }))
}

/**
 * A canonical rendering of one JSON-shaped value: object keys
 * sorted, undefined fields dropped. Two configurations that differ
 * only in key order or in fields left unset render the same key.
 */
function stableValueKey(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'undefined'
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableValueKey(entry)).join(',')}]`
  }
  const entries = Object.entries(value)
    .filter(([, entryValue]) => entryValue !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries
    .map(([key, entryValue]) => `${JSON.stringify(key)}:${stableValueKey(entryValue)}`)
    .join(',')}}`
}

/**
 * The configuration identity of one instance: what it runs, not
 * what it is called or how it is displayed. Two instances with the
 * same identity are the same study applied twice -- same script
 * source, same input overrides, same tester properties -- and draw
 * exactly the same output, so the later one is invisible on the
 * chart: its plots land on the first one's, and (for strategies)
 * the active-strategy rule gives only one of them a legend row.
 * The name and the library link are not part of the identity: the
 * source is the ground truth, and a renamed copy of the same
 * script at the same settings is still the same configuration.
 */
export function studyIdentityKey(study: PaneStudyInstance): string {
  return stableValueKey([study.source, study.inputs ?? {}, study.testerProperties ?? null])
}

/**
 * The first instance in the list that is the candidate's identical
 * twin (same configuration identity), or undefined when the pane
 * carries nothing like it yet.
 */
export function findIdenticalStudy(
  studies: readonly PaneStudyInstance[],
  candidate: PaneStudyInstance,
): PaneStudyInstance | undefined {
  const key = studyIdentityKey(candidate)
  return studies.find((study) => studyIdentityKey(study) === key)
}

/**
 * The instance list with exact duplicates removed, first
 * occurrence kept: an instance whose configuration identity an
 * earlier entry already carries goes away, while a twin at
 * different inputs (or different tester properties) is a different
 * configuration and stays. The input list is returned unchanged
 * (same reference) when nothing was dropped.
 */
export function dedupeStudies(studies: readonly PaneStudyInstance[]): readonly PaneStudyInstance[] {
  const seen = new Set<string>()
  const kept: PaneStudyInstance[] = []
  for (const study of studies) {
    const key = studyIdentityKey(study)
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    kept.push(study)
  }
  return kept.length === studies.length ? studies : kept
}

// Axis settings from the price/time axis menus and the scale-and-
// lines sheet, persisted per pane with the layout; every field is
// optional and defaults to the TradingView-style standard (regular
// mode, auto scale on, scale on the right, UTC axis labels, countdown
// and weekday labels on, last value as value + line, no high/low
// lines).
export const paneScaleSchema = z.object({
  mode: z.enum(['regular', 'percentage', 'indexed', 'logarithmic']).optional(),
  auto: z.boolean().optional(),
  inverted: z.boolean().optional(),
  side: z.enum(['right', 'left']).optional(),
  timeZone: z.enum(['utc', 'local']).optional(),
  countdown: z.boolean().optional(),
  lastValue: z.enum(['value-line', 'value', 'line', 'hidden']).optional(),
  highLow: z.enum(['hidden', 'line', 'value-line']).optional(),
  weekday: z.boolean().optional(),
  dateFormat: z.enum(['weekday-slash', 'text', 'iso', 'dot']).optional(),
  timeFormat: z.enum(['24h', '12h']).optional(),
})

export type PaneScale = z.infer<typeof paneScaleSchema>

export const paneStateSchema = z
  .object({
    symbolId: z.string().regex(SYMBOL_ID_PATTERN),
    source: candleSourceSchema,
    timeframe: z.string(),
    chartType: chartTypeSchema,
    /** Renko only: the fixed box size in price units. Absent derives
     * ~1% of the last close (the spec's Percentage default); the
     * derived value is never written back, so the box tracks the
     * symbol until the user pins one. */
    renkoBoxSize: z.number().positive().optional(),
    // The pane stack's order: true stacks the indicator sub-pane above
    // the main chart (TradingView's move-pane-up), default below.
    // Superseded by stackOrder when several studies are stacked.
    subPaneFirst: z.boolean().optional(),
    // Legacy single-study shape, read-only: superseded by `studies`.
    study: paneStudySchema.optional(),
    studies: z.array(paneStudyInstanceSchema).max(64).optional(),
    /**
     * Top-to-bottom order of the pane stack: "main" for the price
     * chart plus one entry per panel-study instance id. Absent means
     * the default order (main first, studies in stored order).
     */
    stackOrder: z.array(z.string().min(1).max(64)).max(16).optional(),
    /**
     * User-resized stack heights in px, keyed like stackOrder
     * ("main" plus panel-study instance ids). Written only by a
     * resize gesture or a membership rebalance, never by rendering;
     * keys without an entry use the default height for their kind,
     * so layouts written before resizing existed load unchanged.
     */
    stackHeights: z.record(z.string(), z.number().positive().max(100_000)).optional(),
    scale: paneScaleSchema.optional(),
  })
  .superRefine((pane, ctx) => {
    if (pane.source === 'yahoo' && !STOCK_TIMEFRAMES.includes(pane.timeframe)) {
      ctx.addIssue({
        code: 'custom',
        message: `Stock panes use one of ${STOCK_TIMEFRAMES.join(', ')}.`,
        path: ['timeframe'],
      })
    }
    if (pane.source !== 'yahoo' && !CRYPTO_TIMEFRAMES.includes(pane.timeframe)) {
      ctx.addIssue({
        code: 'custom',
        message: 'The timeframe is not served for crypto symbols.',
        path: ['timeframe'],
      })
    }
  })

export type PaneState = z.infer<typeof paneStateSchema>

export const layoutStateSchema = z.object({
  panes: z.array(paneStateSchema).min(1).max(MAX_PANES),
})

export function parsePaneState(value: unknown): PaneState | undefined {
  const parsed = paneStateSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export function parseLayoutState(value: unknown): LayoutState | undefined {
  const parsed = layoutStateSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

export function gridColumns(paneCount: number): number {
  return paneCount <= 1 ? 1 : 2
}

export function defaultPaneState(): PaneState {
  return { symbolId: 'BTCUSDT', source: 'bybit', timeframe: '1m', chartType: 'candles' }
}

export function defaultLayoutState(): LayoutState {
  return {
    panes: [
      defaultPaneState(),
      { symbolId: 'AAPL', source: 'yahoo', timeframe: STOCK_TIMEFRAME, chartType: 'candles' },
    ],
  }
}
