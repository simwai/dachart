import { z } from 'zod'

import { pineCandleSchema, pineTradeViewSchema, type PineInputValue } from './pine.js'

import { type PineCandle } from './pine-candle.interface.js'

import { type PineEquityPoint } from './pine-equity-point.interface.js'

import { type PineInputView } from './pine-input-view.interface.js'

import type { StrategyMetrics } from './strategy-metrics.interface.js'

import { type WfoFold } from './wfo-fold.interface.js'

import { type LinearValues } from './linear-values.interface.js'

import { type WfoSpaceAudit } from './wfo-space-audit.interface.js'

import { type WfoCandidate } from './wfo-candidate.interface.js'

import { type WfoScoredCandidate } from './wfo-scored-candidate.interface.js'

import { type WfoSelection } from './wfo-selection.interface.js'

import { type WfoMetricsSummary } from './wfo-metrics-summary.interface.js'

import { type WfoFoldRecord } from './wfo-fold-record.interface.js'

import { type WfoRunIdentity } from './wfo-run-identity.interface.js'

// Walk-forward optimisation, Phase 1 (expanding only). This module is
// the methodology core: fold construction, space audit, deterministic
// selection, stitching and the config hash are pure functions so the
// whole procedure is testable without a worker and reproducible
// bit-for-bit from the hash. The binding rules live in the WFO spec
// (house research standard): expanding is the default reading, train
// scores are computed on series sliced at the fold boundary (never by
// filtering a full run, which would leak OOS exits into train), and
// static and walk-forward numbers are separate classes everywhere.

export const WFO_ENGINE_VERSION = 'openpinescript@0.2.2'

export const WFO_TIE_BREAK_VERSION = 1

/** A fold whose train window holds fewer bars than this is skipped:
 * indicator warm-up would dominate the measurement. */
export const WFO_DEFAULT_MIN_TRAIN_BARS = 200

export const WFO_MAX_VALUES_PER_DIMENSION = 64

export const WFO_SOFT_EVALUATION_LIMIT = 2_500

export const WFO_HARD_EVALUATION_LIMIT = 25_000

/** Boolean admission threshold for a later phase: |Δ score| at or
 * above this share of the on-run's score magnitude counts as a pulse. */
export const WFO_BOOLEAN_PULSE_SHARE = 0.05

export const wfoCadenceSchema = z.enum(['week', 'month', 'quarter'])

export type WfoCadence = z.infer<typeof wfoCadenceSchema>

export const wfoScoreSchema = z.enum(['stern', 'calmar'])

export type WfoScoreKind = z.infer<typeof wfoScoreSchema>

/**
 * The two run axes: validation is the protocol that judges the
 * found parameters, search is only how candidates are proposed.
 * They are independent settings, never a mode switch — Bayesian
 * search inside walk-forward folds is the house standard, and a
 * single-window run is a search result (a candidate), not a
 * validation, whatever search produced it.
 */
export const wfoValidationSchema = z.enum(['walk-forward', 'single-window'])

export type WfoValidation = z.infer<typeof wfoValidationSchema>

export const wfoSearchSchema = z.enum(['bayesian', 'grid', 'random'])

export type WfoSearch = z.infer<typeof wfoSearchSchema>

/** UI sugar over the two axes: a preset names one axis pairing,
 * and "custom" names every other pairing. It is stored with the
 * run so the runs list can show the pairing the user picked
 * without re-deriving it. */
export const wfoPresetSchema = z.enum(['quick', 'walk-forward-validation', 'custom'])

export type WfoPreset = z.infer<typeof wfoPresetSchema>

/** Evaluations a non-grid search may spend per fold (or on the
 * single window). The hard evaluation limit still bounds the run
 * as a whole; this budget is what keeps a sampler honest. */
export const WFO_DEFAULT_SEARCH_BUDGET = 60

export const WFO_DEFAULT_SEARCH_SEED = 42

const pineInputValueSchema = z.union([z.number(), z.string(), z.boolean()])

export const wfoDimensionSchema = z.object({
  inputId: z.string().min(1),
  kind: z.enum(['int', 'float', 'categorical']),
  /** The exact list that will run; a stored config means these
   * candidates forever, never a range that could be re-read. */
  values: z.array(pineInputValueSchema).min(1),
  stepMode: z.enum(['linear', 'fibonacci']).optional(),
})

export type WfoDimension = z.infer<typeof wfoDimensionSchema>

export const wfoFixedInputSchema = z.object({
  id: z.string().min(1),
  value: pineInputValueSchema,
  reason: z.enum(['categorical-fixed', 'not-optimisable', 'boolean-default']),
})

export type WfoFixedInput = z.infer<typeof wfoFixedInputSchema>

/**
 * A cross-parameter space rule: a candidate is excluded when the
 * comparison holds (fastLen >= slowLen is the canonical case). Rules
 * are part of the stored config and the hash, because a rule changes
 * which candidates exist and therefore what a result means.
 */
export const wfoExclusionSchema = z.object({
  inputId: z.string().min(1),
  op: z.enum(['lt', 'lte', 'gt', 'gte', 'eq', 'neq']),
  otherInputId: z.string().min(1),
})

export type WfoExclusion = z.infer<typeof wfoExclusionSchema>

/** Whether one rule excludes a candidate. Ordering comparisons only
 * apply to numbers; equality applies to any value pair. A rule whose
 * inputs are not both varied by the space never matches. */
export function exclusionMatches(
  rule: WfoExclusion,
  varied: Readonly<Record<string, PineInputValue>>,
): boolean {
  const left = varied[rule.inputId]
  const right = varied[rule.otherInputId]
  if (left === undefined || right === undefined) {
    return false
  }
  if (rule.op === 'eq') {
    return left === right
  }
  if (rule.op === 'neq') {
    return left !== right
  }
  if (typeof left !== 'number' || typeof right !== 'number') {
    return false
  }
  switch (rule.op) {
    case 'lt':
      return left < right
    case 'lte':
      return left <= right
    case 'gt':
      return left > right
    case 'gte':
      return left >= right
  }
}

export function candidateExcluded(
  exclusions: readonly WfoExclusion[],
  varied: Readonly<Record<string, PineInputValue>>,
): boolean {
  return exclusions.some((rule) => exclusionMatches(rule, varied))
}

export const wfoBooleanPrePassSchema = z.object({
  id: z.string().min(1),
  onScore: z.number(),
  offScore: z.number(),
  delta: z.number(),
})

export type WfoBooleanPrePass = z.infer<typeof wfoBooleanPrePassSchema>

export const wfoConfigSchema = z.object({
  /** Phase 1 is expanding only; rolling is a later phase's reading. */
  mode: z.literal('expanding'),
  cadence: wfoCadenceSchema,
  minTrainMonths: z.number().min(1).max(60),
  score: wfoScoreSchema,
  gate: z.boolean(),
  minTrainBars: z.number().int().positive().default(WFO_DEFAULT_MIN_TRAIN_BARS),
  dimensions: z.array(wfoDimensionSchema),
  exclusions: z.array(wfoExclusionSchema),
  fixedInputs: z.array(wfoFixedInputSchema),
  booleanPrePass: z.array(wfoBooleanPrePassSchema),
  /** The instance's effective tester properties, by value: WFO
   * optimises inputs only, never the cost basis. */
  propertiesRef: z.record(z.string(), pineInputValueSchema),
  tieBreakVersion: z.literal(WFO_TIE_BREAK_VERSION),
  /** The run axes. Optional because stored configs predate them:
   * an absent validation reads as walk-forward and an absent
   * search as grid, which is what those runs actually did. */
  validation: wfoValidationSchema.optional(),
  search: wfoSearchSchema.optional(),
  /** Per-fold evaluation budget for non-grid searches. */
  budget: z.number().int().positive().optional(),
  /** Sampler seed, stored so a sampled run can be reproduced. */
  seed: z.number().int().optional(),
  preset: wfoPresetSchema.optional(),
})

export type WfoConfig = z.infer<typeof wfoConfigSchema>

/**
 * The headline a layout carries for a walk-forward result: enough to
 * show what was measured without the fold record, which stays in the
 * computing device's IndexedDB and is never uploaded.
 */
export const wfoResultSummarySchema = z.object({
  configHash: z.string().min(1),
  createdAtMs: z.number(),
  foldsMeasured: z.number().int().nonnegative(),
  foldsTotal: z.number().int().nonnegative(),
  coverage: z.enum(['complete', 'cancelled']),
  stitchedNetProfitPct: z.number().nullable(),
  stitchedStern: z.number(),
  stitchedCalmar: z.number().nullable(),
})

export type WfoResultSummary = z.infer<typeof wfoResultSummarySchema>

export function defaultWfoConfig(
  propertiesRef: Record<string, PineInputValue>,
): Omit<WfoConfig, 'dimensions' | 'exclusions' | 'fixedInputs' | 'booleanPrePass'> {
  return {
    mode: 'expanding',
    cadence: 'month',
    minTrainMonths: 6,
    score: 'stern',
    gate: true,
    minTrainBars: WFO_DEFAULT_MIN_TRAIN_BARS,
    propertiesRef,
    tieBreakVersion: WFO_TIE_BREAK_VERSION,
  }
}

// ---------------------------------------------------------------------------
// Calendar folds (UTC; boundaries are calendar acts, never bar counts)

const DAY_MS = 86_400_000

function addMonthsMs(ms: number, months: number): number {
  const date = new Date(ms)
  date.setUTCMonth(date.getUTCMonth() + months)
  return date.getTime()
}

/** The first cadence boundary at or after `ms`. */
export function cadenceBoundaryAtOrAfter(ms: number, cadence: WfoCadence): number {
  const date = new Date(ms)
  if (cadence === 'week') {
    // Weeks start Monday 00:00 UTC.
    const dayStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
    const dow = new Date(dayStart).getUTCDay()
    const monday = dayStart - ((dow + 6) % 7) * DAY_MS
    return monday >= ms ? monday : monday + 7 * DAY_MS
  }
  if (cadence === 'month') {
    const first = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)
    return first >= ms ? first : addMonthsMs(first, 1)
  }
  const quarterStartMonth = Math.floor(date.getUTCMonth() / 3) * 3
  const first = Date.UTC(date.getUTCFullYear(), quarterStartMonth, 1)
  return first >= ms ? first : addMonthsMs(first, 3)
}

/** The cadence boundary strictly after `ms` (ms is on a boundary). */
export function nextCadenceBoundary(ms: number, cadence: WfoCadence): number {
  if (cadence === 'week') {
    return ms + 7 * DAY_MS
  }
  return addMonthsMs(ms, cadence === 'month' ? 1 : 3)
}

export type WfoFoldBuild =
  | {
      readonly status: 'ok'
      readonly folds: readonly WfoFold[]
      /** Where measurement actually ends, after a dropped tail. */
      readonly effectiveEndMs: number
      readonly droppedTail: boolean
    }
  | { readonly status: 'too-short'; readonly spanMonths: number; readonly neededMonths: number }

/**
 * Build the expanding fold structure inside the data window. The
 * window is the resolved tester range over the pane's candles; folds
 * are built from the window's own bars, so bar counts are the bars a
 * fold would really see.
 */
export function buildFolds(
  candles: readonly PineCandle[],
  cadence: WfoCadence,
  minTrainMonths: number,
): WfoFoldBuild {
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (first === undefined || last === undefined) {
    return { status: 'too-short', spanMonths: 0, neededMonths: minTrainMonths }
  }
  const w0 = first.time
  const w1 = last.time
  // The window must fit the minimum train plus one full cadence step;
  // the span is measured in bar spans, so the last bar counts with
  // its own duration, not just its open time.
  const barMs = candles.length > 1 ? (w1 - w0) / (candles.length - 1) : DAY_MS
  const firstBoundary = cadenceBoundaryAtOrAfter(addMonthsMs(w0, minTrainMonths), cadence)
  if (nextCadenceBoundary(firstBoundary, cadence) > w1 + barMs) {
    const spanMonths = (w1 - w0) / (30.4375 * DAY_MS)
    return {
      status: 'too-short',
      spanMonths: Math.round(spanMonths * 10) / 10,
      neededMonths: minTrainMonths + (cadence === 'week' ? 0.25 : cadence === 'month' ? 1 : 3),
    }
  }
  const boundaries: number[] = []
  for (let b = firstBoundary; b <= w1; b = nextCadenceBoundary(b, cadence)) {
    boundaries.push(b)
  }
  // Fold membership is index math, not per-fold scans. The series is
  // ascending in time (the window logic above already reads it that
  // way), so a boundary's bar count is the distance between two
  // lower-bound searches. The scan version this replaces filtered the
  // whole series twice per fold — O(folds x candles) visits, and in
  // the app every visit crosses Vue's reactive proxy traps on the
  // candle array, which froze the optimiser panel for seconds on a
  // phone over the full-history window (2027-01-01). The folds only
  // ever carried counts and the last OOS bar's time, never the bars
  // themselves, so the counts are all that is computed here.
  const firstIndexAtOrAfter = (ms: number): number => {
    let lo = 0
    let hi = candles.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if ((candles[mid] as PineCandle).time < ms) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }
    return lo
  }
  const folds: WfoFold[] = []
  let droppedTail = false
  let effectiveEndMs = w1
  for (const [i, boundary] of boundaries.entries()) {
    const isLast = i === boundaries.length - 1
    const oosEndExclusive = isLast ? w1 + 1 : (boundaries[i + 1] as number)
    if (isLast && w1 - boundary + barMs < DAY_MS) {
      // An OOS window under a day carries no measurement; the drop is
      // disclosed as the effective data end instead of faking a fold.
      droppedTail = true
      effectiveEndMs = boundary - 1
      continue
    }
    const trainEnd = firstIndexAtOrAfter(boundary)
    const oosEnd = firstIndexAtOrAfter(oosEndExclusive)
    const oosBarCount = oosEnd - trainEnd
    if (oosBarCount === 0) {
      continue
    }
    const nominalEnd = nextCadenceBoundary(boundary, cadence)
    const partial = isLast && w1 - boundary + barMs < (nominalEnd - boundary) / 2
    folds.push({
      index: folds.length,
      trainStartMs: w0,
      boundaryMs: boundary,
      oosEndExclusiveMs: oosEndExclusive,
      oosLastBarMs: candles[oosEnd - 1]?.time ?? boundary,
      trainBarCount: trainEnd,
      oosBarCount,
      partial,
    })
  }
  if (folds.length === 0) {
    const spanMonths = (w1 - w0) / (30.4375 * DAY_MS)
    return {
      status: 'too-short',
      spanMonths: Math.round(spanMonths * 10) / 10,
      neededMonths: minTrainMonths + (cadence === 'week' ? 0.25 : cadence === 'month' ? 1 : 3),
    }
  }
  return { status: 'ok', folds, effectiveEndMs, droppedTail }
}

// ---------------------------------------------------------------------------
// Parameter space

const LENGTH_PATTERN = /length|period|lookback|len/i

export function isLengthInput(id: string, title: string): boolean {
  return LENGTH_PATTERN.test(id) || LENGTH_PATTERN.test(title)
}

/**
 * Fibonacci values inside [min, max], with the house probe values
 * (55, 99, 144) added when in range and the default value always
 * present — a space that excludes the default cannot detect
 * "defaults beat reselection".
 */
export function fibonacciValues(min: number, max: number, defaultValue: number): number[] {
  const values = new Set<number>()
  let a = 1
  let b = 2
  while (a <= max) {
    if (a >= min) {
      values.add(a)
    }
    const next = a + b
    a = b
    b = next
  }
  for (const probe of [55, 99, 144]) {
    if (probe >= min && probe <= max) {
      values.add(probe)
    }
  }
  if (defaultValue >= min && defaultValue <= max) {
    values.add(defaultValue)
  }
  return [...values].sort((x, y) => x - y)
}

export function linearValues(
  min: number,
  max: number,
  step: number,
  defaultValue: number,
  integer: boolean,
): LinearValues {
  const safeStep = step > 0 ? step : 1
  const values: number[] = []
  for (
    let value = min;
    value <= max + 1e-9 && values.length <= WFO_MAX_VALUES_PER_DIMENSION + 1;
    value += safeStep
  ) {
    values.push(integer ? Math.round(value) : Math.round(value * 1e10) / 1e10)
  }
  const deduped = [...new Set(values)]
  let defaultInserted = false
  if (defaultValue >= min && defaultValue <= max && !deduped.includes(defaultValue)) {
    deduped.push(defaultValue)
    deduped.sort((x, y) => x - y)
    defaultInserted = true
  }
  return { values: deduped, defaultInserted }
}

export type WfoInputKind = 'int' | 'float' | 'categorical' | 'bool' | 'fixed'

export function classifyInput(type: string, hasOptions: boolean): WfoInputKind {
  if (type === 'integer') {
    return 'int'
  }
  if (type === 'float') {
    return 'float'
  }
  if (type === 'bool') {
    return 'bool'
  }
  if (type === 'string' && hasOptions) {
    return 'categorical'
  }
  return 'fixed'
}

/**
 * Classify a projected input view for the space. The engine projects
 * untyped input() calls loosely: a boolean, colour or option input
 * can arrive typed "float" with a non-numeric default (the LTB Pivot
 * strategy's four "Show …" toggles all do), so the value kind
 * outranks the declared type — a numeric dimension built on a
 * non-numeric default would vary a number the script never reads as
 * one, over a range collapsed to that non-number's stand-in 0. An
 * option list makes any input a categorical: Pine constrains it to
 * the list, whatever its value type.
 */
export function classifyInputView(input: PineInputView): WfoInputKind {
  if (typeof input.defaultValue === 'boolean') {
    return 'bool'
  }
  if (input.options !== undefined && input.options.length > 0) {
    return 'categorical'
  }
  if (typeof input.defaultValue === 'string') {
    return 'fixed'
  }
  return classifyInput(input.type, false)
}

const PRESENTATION_TITLE_START = /^(show|display|hide)\b/i

const PRESENTATION_TITLE_WORD = /\b(colou?rs?|text size|font size)\b/i

const PRESENTATION_GROUP = /\b(display|colou?rs?|appearance)\b/i

/**
 * A conservative screen for presentation settings: an input that
 * only changes what a run looks like (drawn labels, colours, a
 * display group) never becomes a dimension, because varying it
 * re-measures the same trades under different cosmetics. The screen
 * is deliberately narrow — a missed presentation input stays an
 * ordinary dimension the user can uncheck, while a false hit would
 * silently shrink a real parameter space. "Width" alone does not
 * match: a channel width is a trading parameter; only display
 * vocabulary does.
 */
export function isPresentationInput(input: PineInputView): boolean {
  if (PRESENTATION_TITLE_START.test(input.title) || PRESENTATION_TITLE_WORD.test(input.title)) {
    return true
  }
  return input.group !== undefined && PRESENTATION_GROUP.test(input.group)
}

/** The pre-run audit: counts, caps and the defaults-inside rule. */
export function auditSpace(dimensions: readonly WfoDimension[], foldCount: number): WfoSpaceAudit {
  const errors: string[] = []
  const warnings: string[] = []
  let combinations = 1
  for (const dimension of dimensions) {
    if (dimension.values.length === 0) {
      errors.push(`empty-values:${dimension.inputId}`)
    }
    if (dimension.values.length > WFO_MAX_VALUES_PER_DIMENSION) {
      errors.push(`too-many-values:${dimension.inputId}:${dimension.values.length}`)
    }
    combinations *= Math.max(1, dimension.values.length)
  }
  if (dimensions.length === 0) {
    errors.push('no-dimensions')
  }
  const totalEvaluations = combinations * foldCount + foldCount + 1
  if (totalEvaluations > WFO_HARD_EVALUATION_LIMIT) {
    errors.push(`over-hard-limit:${totalEvaluations}`)
  } else if (totalEvaluations > WFO_SOFT_EVALUATION_LIMIT) {
    warnings.push(`over-soft-limit:${totalEvaluations}`)
  }
  return { combinations, totalEvaluations, errors, warnings }
}

/** The dimension contributing the most combinations (for coarsening). */
export function largestDimension(dimensions: readonly WfoDimension[]): WfoDimension | undefined {
  return dimensions.reduce<WfoDimension | undefined>(
    (largest, dimension) =>
      largest === undefined || dimension.values.length > largest.values.length
        ? dimension
        : largest,
    undefined,
  )
}

/**
 * Cartesian product in a fixed order: dimensions in declaration
 * order, the last dimension varying fastest. An optional exclusion
 * predicate drops tuples before they become candidates (a space rule
 * the caller owns, e.g. fast < slow); exclusions are the caller's
 * disclosed choice, never a silent filter here.
 */
export function enumerateCandidates(
  dimensions: readonly WfoDimension[],
  baseInputs: Readonly<Record<string, PineInputValue>>,
  exclude?: (varied: Readonly<Record<string, PineInputValue>>) => boolean,
): WfoCandidate[] {
  const candidates: WfoCandidate[] = []
  const varied: Record<string, PineInputValue> = {}
  const tuple: number[] = new Array(dimensions.length).fill(0)
  const walk = (depth: number): void => {
    if (depth === dimensions.length) {
      if (exclude !== undefined && exclude({ ...varied })) {
        return
      }
      candidates.push({
        varied: { ...varied },
        inputs: { ...baseInputs, ...varied },
        tuple: [...tuple],
      })
      return
    }
    const dimension = dimensions[depth] as WfoDimension
    for (const [valueIndex, value] of dimension.values.entries()) {
      varied[dimension.inputId] = value
      tuple[depth] = valueIndex
      walk(depth + 1)
    }
  }
  walk(0)
  return candidates
}

export type WfoSelectionOutcome = 'selected' | 'gate-blocked' | 'score-undefined' | 'failed'

function compareTuples(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff !== 0) {
      return diff
    }
  }
  return 0
}

/**
 * Rank by score (descending; undefined below every defined value),
 * then by closed train trades (more evidence wins), then by the
 * lexicographically smallest tuple. No tie survives this order.
 */
export function rankCandidates(
  scored: readonly WfoScoredCandidate[],
): readonly WfoScoredCandidate[] {
  return [...scored].sort((a, b) => {
    if (a.errored !== b.errored) {
      return a.errored ? 1 : -1
    }
    if (a.score === undefined && b.score !== undefined) {
      return 1
    }
    if (a.score !== undefined && b.score === undefined) {
      return -1
    }
    if (a.score !== undefined && b.score !== undefined && a.score !== b.score) {
      return b.score - a.score
    }
    if (a.closedTrades !== b.closedTrades) {
      return b.closedTrades - a.closedTrades
    }
    return compareTuples(a.candidate.tuple, b.candidate.tuple)
  })
}

export function selectWinner(
  scored: readonly WfoScoredCandidate[],
  scoreKind: WfoScoreKind,
  gate: boolean,
): WfoSelection {
  const viable = scored.filter((entry) => !entry.errored)
  if (viable.length === 0) {
    return { outcome: 'failed', best: undefined }
  }
  const best = rankCandidates(viable)[0] as WfoScoredCandidate
  if (scoreKind === 'calmar' && best.score === undefined) {
    // Every candidate's score is undefined (an undefined score ranks
    // below every defined one, so the best being undefined means all
    // are): there is nothing defensible to select, gate or no gate.
    return { outcome: 'score-undefined', best }
  }
  if (gate && !(best.score !== undefined && best.score > 0)) {
    return { outcome: 'gate-blocked', best }
  }
  return { outcome: 'selected', best }
}

// ---------------------------------------------------------------------------
// Stitching: fold returns chained onto the run's initial capital

export type WfoStitchSegment =
  | {
      readonly kind: 'measured'
      /** The fold run's full equity curve (the slice is taken here). */
      readonly equity: readonly PineEquityPoint[]
      readonly startMs: number
      readonly endExclusiveMs: number
      /** Bar times inside the window, for folds whose slice is empty. */
      readonly barTimes: readonly number[]
    }
  | { readonly kind: 'flat'; readonly barTimes: readonly number[] }

/**
 * Chain fold returns bar by bar: each window point multiplies the
 * stitched level by the fold run's point-to-point ratio (the base is
 * the run's equity just before the window, so a fold's first measured
 * bar carries its own return). Flat segments hold the level.
 */
export function stitchFolds(
  segments: readonly WfoStitchSegment[],
  initialCapital: number,
): PineEquityPoint[] {
  const stitched: PineEquityPoint[] = []
  let level = initialCapital
  for (const segment of segments) {
    if (segment.kind === 'flat' || segment.equity.length === 0) {
      for (const timeMs of segment.barTimes) {
        stitched.push({ timeMs, equity: level })
      }
      continue
    }
    let previous: number | undefined
    for (const point of segment.equity) {
      if (point.timeMs < segment.startMs) {
        previous = point.equity
        continue
      }
      if (point.timeMs >= segment.endExclusiveMs) {
        break
      }
      const base = previous ?? initialCapital
      if (base > 0 && point.equity >= 0) {
        level *= point.equity / base
      }
      previous = point.equity
      stitched.push({ timeMs: point.timeMs, equity: level })
    }
    if (
      !segment.equity.some(
        (point) => point.timeMs >= segment.startMs && point.timeMs < segment.endExclusiveMs,
      )
    ) {
      for (const timeMs of segment.barTimes) {
        stitched.push({ timeMs, equity: level })
      }
    }
  }
  return stitched
}

export function toMetricsSummary(metrics: StrategyMetrics): WfoMetricsSummary {
  return {
    netProfit: metrics.netProfit,
    netProfitPct: metrics.netProfitPct ?? null,
    grossProfit: metrics.grossProfit,
    grossLoss: metrics.grossLoss,
    profitFactor: metrics.profitFactor ?? null,
    closedTrades: metrics.totalTrades,
    winRatePct: metrics.percentProfitable ?? null,
    maxDrawdown: metrics.maxDrawdown ?? null,
    maxDrawdownPct: metrics.maxDrawdownPct ?? null,
    stern: metrics.sternScore,
    calmar: metrics.calmarRatio ?? null,
  }
}

export type WfoFoldGate =
  'passed' | 'off' | 'blocked' | 'score-undefined' | 'failed' | 'train-too-short'

const wfoMetricsSummarySchema = z.object({
  netProfit: z.number(),
  netProfitPct: z.number().nullable(),
  grossProfit: z.number(),
  grossLoss: z.number(),
  profitFactor: z.number().nullable(),
  closedTrades: z.number(),
  winRatePct: z.number().nullable(),
  maxDrawdown: z.number().nullable(),
  maxDrawdownPct: z.number().nullable(),
  stern: z.number(),
  calmar: z.number().nullable(),
})

const wfoPersistedTrialSchema = z.object({
  varied: z.record(z.string(), pineInputValueSchema),
  tuple: z.array(z.number()),
  score: z.number().nullable(),
  metrics: wfoMetricsSummarySchema.nullable(),
})

const wfoFoldRecordSchema = z.object({
  index: z.number(),
  trainStartMs: z.number(),
  trainEndMs: z.number(),
  oosStartMs: z.number(),
  oosEndMs: z.number(),
  candidateCount: z.number(),
  candidatesErrored: z.number(),
  /** Best finite train score after each evaluation, in evaluation
   * order (null until the first scoreable candidate). The search's
   * convergence record; grid runs carry it in enumeration order. */
  curve: z.array(z.number().nullable()).optional(),
  winnerInputs: z.record(z.string(), pineInputValueSchema).nullable(),
  winnerVaried: z.record(z.string(), pineInputValueSchema),
  trainScore: z.number().nullable(),
  gate: z.enum(['passed', 'off', 'blocked', 'score-undefined', 'failed', 'train-too-short']),
  oos: wfoMetricsSummarySchema.nullable(),
  funding: z.number().nullable(),
  trades: z.array(pineTradeViewSchema),
  partial: z.boolean(),
  trials: z.array(wfoPersistedTrialSchema).optional(),
  trialsTruncated: z.boolean().optional(),
})

const pineEquityPointSchema = z.object({ timeMs: z.number(), equity: z.number() })

/** The stored-record schema: results come back out of IndexedDB,
 * where an older build's shape may still sit, so reads validate. */
export const wfoRunRecordSchema = z.object({
  configHash: z.string(),
  createdAtMs: z.number(),
  strategyTitle: z.string(),
  scriptSourceHash: z.string(),
  symbol: z.string(),
  timeframe: z.string(),
  dataSource: z.string(),
  dataStartMs: z.number(),
  dataEndMs: z.number(),
  barCount: z.number(),
  config: wfoConfigSchema,
  baseInputs: z.record(z.string(), pineInputValueSchema).optional(),
  coverage: z.enum(['complete', 'cancelled']),
  foldsTotal: z.number(),
  folds: z.array(wfoFoldRecordSchema),
  stitchedEquity: z.array(pineEquityPointSchema),
  stitchedTrades: z.array(pineTradeViewSchema),
  stitched: wfoMetricsSummarySchema,
  staticResult: wfoMetricsSummarySchema,
  staticTrades: z.number(),
  funding: z.object({
    total: z.number().nullable(),
    foldsCovered: z.number(),
    foldsTotal: z.number(),
  }),
  device: z.object({ poolSize: z.number(), probeMs: z.number(), wallMs: z.number() }),
  droppedTail: z.boolean(),
  /** True when a sampled search's space fit inside its budget and
   * the run enumerated the whole space instead: the honest label
   * for that run is exhaustive grid, not the requested sampler. */
  exhaustive: z.boolean().optional(),
})

const wfoCandidateSchema = z.object({
  varied: z.record(z.string(), pineInputValueSchema),
  inputs: z.record(z.string(), pineInputValueSchema),
  tuple: z.array(z.number()),
})

const wfoScoredCandidateSchema = z.object({
  candidate: wfoCandidateSchema,
  // An unscored candidate (undefined Calmar, errored run) is null in
  // storage; the runner maps it back to undefined on resume.
  score: z.number().nullable(),
  closedTrades: z.number(),
  errored: z.boolean(),
  metrics: wfoMetricsSummarySchema.nullable().optional(),
})

const wfoStitchSegmentSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('measured'),
    equity: z.array(pineEquityPointSchema),
    startMs: z.number(),
    endExclusiveMs: z.number(),
    barTimes: z.array(z.number()),
  }),
  z.object({ kind: z.literal('flat'), barTimes: z.array(z.number()) }),
])

/** The checkpoint schema: a job's resumable state comes back out of
 * IndexedDB, where an interrupted write may have left a partial
 * shape, so reads validate and drop what does not parse. */
export const wfoJobCheckpointSchema = z.object({
  probeMs: z.number().nullable(),
  staticResult: wfoMetricsSummarySchema.nullable(),
  staticTrades: z.number(),
  evaluationsDone: z.number(),
  folds: z.array(wfoFoldRecordSchema),
  segments: z.array(wfoStitchSegmentSchema),
  currentFoldIndex: z.number(),
  currentFoldStage: z.enum(['evaluating', 'evaluated']),
  currentFoldScored: z.array(wfoScoredCandidateSchema),
  currentFoldExhaustive: z.boolean(),
  runExhaustive: z.boolean(),
})

export const wfoJobContextSchema = z.object({
  instanceKey: z.string(),
  source: z.string(),
  symbol: z.string(),
  timeframe: z.string(),
  appTimeframe: z.string(),
  baseInputs: z.record(z.string(), pineInputValueSchema),
  properties: z.record(z.string(), pineInputValueSchema),
  config: wfoConfigSchema,
  initialCapital: z.number(),
  strategyTitle: z.string(),
  dataSource: z.string(),
  poolSize: z.number(),
  dataStartMs: z.number(),
  dataEndMs: z.number(),
  barCount: z.number(),
})

/** The stored-job schema, validated on read like the run record's:
 * a job that does not parse is dropped, never resumed. */
export const wfoJobRecordSchema = z.object({
  jobId: z.string(),
  configHash: z.string(),
  status: z.enum(['running', 'paused', 'cancelled']),
  createdAtMs: z.number(),
  updatedAtMs: z.number(),
  context: wfoJobContextSchema,
  candles: z.array(pineCandleSchema),
})

export const wfoJobProgressSchema = z.object({
  jobId: z.string(),
  updatedAtMs: z.number(),
  elapsedMs: z.number(),
  foldsCompleted: z.number(),
  foldsTotal: z.number(),
  candidatesCompleted: z.number(),
  candidatesTotal: z.number(),
  bestScore: z.number().nullable(),
  foldTrials: z.number().nullable().optional(),
  foldTrialsTotal: z.number().nullable().optional(),
  checkpoint: wfoJobCheckpointSchema,
})

/**
 * The scored candidate as storage carries it: `score: undefined`
 * (an unscored or errored candidate) is null in the checkpoint,
 * because undefined does not survive a storage round trip. These
 * two mappers are the only place that translation happens.
 */
export function toStoredScoredCandidate(entry: WfoScoredCandidate): {
  candidate: WfoCandidate
  score: number | null
  closedTrades: number
  errored: boolean
  metrics?: WfoMetricsSummary | null
} {
  return {
    candidate: entry.candidate,
    score: entry.score ?? null,
    closedTrades: entry.closedTrades,
    errored: entry.errored,
    // Only candidates scored since metrics retention carry the key;
    // adding it to older in-memory candidates would change their
    // shape on a storage round trip.
    ...(entry.metrics === undefined ? {} : { metrics: entry.metrics }),
  }
}

export function fromStoredScoredCandidate(stored: {
  candidate: WfoCandidate
  score: number | null
  closedTrades: number
  errored: boolean
  metrics?: WfoMetricsSummary | null | undefined
}): WfoScoredCandidate {
  return {
    candidate: stored.candidate,
    score: stored.score ?? undefined,
    closedTrades: stored.closedTrades,
    errored: stored.errored,
    // A checkpoint written before metrics were retained has no
    // metrics key at all; inventing null for it would change the
    // candidate's shape on resume.
    ...(stored.metrics === undefined ? {} : { metrics: stored.metrics }),
  }
}

/**
 * Per-dimension winner distribution across the measured folds.
 * A fold counts only once it carries an OOS measurement: a
 * gate-blocked, failed or too-short fold selected a winner on its
 * train window but was never measured, so it says nothing about
 * stability. `measured` reports how many folds did count, because
 * a dimension with zero measured folds has no distribution at
 * all — its empty entries and 0 share mean "no data", and a
 * caller must be able to tell that apart from a measured zero.
 */
export function winnerDistribution(
  folds: readonly WfoFoldRecord[],
  dimensions: readonly WfoDimension[],
): readonly {
  inputId: string
  entries: readonly { value: PineInputValue; folds: number }[]
  modalShare: number
  measured: number
}[] {
  return dimensions.map((dimension) => {
    const counts = new Map<PineInputValue, number>()
    let measured = 0
    for (const fold of folds) {
      if (fold.oos === null) {
        continue
      }
      const value = fold.winnerVaried[dimension.inputId]
      if (value === undefined) {
        continue
      }
      measured += 1
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }
    const entries = dimension.values
      .filter((value) => counts.has(value))
      .map((value) => ({ value, folds: counts.get(value) as number }))
      .sort((a, b) => b.folds - a.folds)
    const modal = entries[0]?.folds ?? 0
    return {
      inputId: dimension.inputId,
      entries,
      modalShare: measured > 0 ? modal / measured : 0,
      measured,
    }
  })
}

/** Folds whose winner differs from the previous measured fold's. */
export function winnerChanges(folds: readonly WfoFoldRecord[]): {
  changed: number
  measured: number
} {
  let changed = 0
  let measured = 0
  let previous: string | undefined
  for (const fold of folds) {
    if (fold.oos === null) {
      continue
    }
    measured += 1
    const key = JSON.stringify(fold.winnerVaried)
    if (previous !== undefined && key !== previous) {
      changed += 1
    }
    previous = key
  }
  return { changed, measured }
}

// ---------------------------------------------------------------------------
// Config hash: SHA-256 over the canonical JSON of the run's identity

/** Canonical JSON: object keys sorted recursively, so two configs
 * that mean the same thing hash the same. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null'
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(',')}]`
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`).join(',')}}`
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function wfoConfigHash(config: WfoConfig, identity: WfoRunIdentity): Promise<string> {
  const scriptSourceHash = await sha256Hex(identity.scriptSource)
  return sha256Hex(
    canonicalJson({
      scriptSourceHash,
      engineVersion: WFO_ENGINE_VERSION,
      symbol: identity.symbol,
      timeframe: identity.timeframe,
      data: { first: identity.firstBarMs, last: identity.lastBarMs, bars: identity.barCount },
      properties: config.propertiesRef,
      dimensions: config.dimensions.map((dimension) => ({
        inputId: dimension.inputId,
        kind: dimension.kind,
        values: dimension.values,
      })),
      exclusions: config.exclusions,
      fixedInputs: config.fixedInputs,
      booleanAdmissions: config.booleanPrePass.map((entry) => entry.id),
      mode: config.mode,
      cadence: config.cadence,
      minTrainMonths: config.minTrainMonths,
      minTrainBars: config.minTrainBars,
      score: config.score,
      gate: config.gate,
      tieBreakVersion: config.tieBreakVersion,
      // The axes join the identity only when a config carries them:
      // canonicalJson drops undefined, so a pre-axes config keeps
      // the hash its run was stored under.
      validation: config.validation,
      search: config.search,
      budget: config.budget,
      seed: config.seed,
      preset: config.preset,
    }),
  )
}

/** A script using unseeded randomness cannot honour the
 * reproducibility contract; the scan is a heuristic and says so. */
export function sourceUsesRandomness(source: string): boolean {
  return source.includes('math.random(')
}
