import { z } from "zod"

import {
  pineTradeViewSchema,
  type PineCandle,
  type PineEquityPoint,
  type PineInputValue,
  type PineInputView,
  type PineTradeView,
} from "./pine.js"
import type { StrategyMetrics } from "./strategy-metrics.js"

// Walk-forward optimisation, Phase 1 (expanding only). This module is
// the methodology core: fold construction, space audit, deterministic
// selection, stitching and the config hash are pure functions so the
// whole procedure is testable without a worker and reproducible
// bit-for-bit from the hash. The binding rules live in the WFO spec
// (house research standard): expanding is the default reading, train
// scores are computed on series sliced at the fold boundary (never by
// filtering a full run, which would leak OOS exits into train), and
// static and walk-forward numbers are separate classes everywhere.

export const WFO_ENGINE_VERSION = "openpinescript@0.2.2"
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

export const wfoCadenceSchema = z.enum(["week", "month", "quarter"])
export type WfoCadence = z.infer<typeof wfoCadenceSchema>

export const wfoScoreSchema = z.enum(["stern", "calmar"])
export type WfoScoreKind = z.infer<typeof wfoScoreSchema>

const pineInputValueSchema = z.union([z.number(), z.string(), z.boolean()])

export const wfoDimensionSchema = z.object({
  inputId: z.string().min(1),
  kind: z.enum(["int", "float", "categorical"]),
  /** The exact list that will run; a stored config means these
   * candidates forever, never a range that could be re-read. */
  values: z.array(pineInputValueSchema).min(1),
  stepMode: z.enum(["linear", "fibonacci"]).optional(),
})

export type WfoDimension = z.infer<typeof wfoDimensionSchema>

export const wfoFixedInputSchema = z.object({
  id: z.string().min(1),
  value: pineInputValueSchema,
  reason: z.enum(["categorical-fixed", "not-optimisable", "boolean-default"]),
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
  op: z.enum(["lt", "lte", "gt", "gte", "eq", "neq"]),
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
  if (rule.op === "eq") {
    return left === right
  }
  if (rule.op === "neq") {
    return left !== right
  }
  if (typeof left !== "number" || typeof right !== "number") {
    return false
  }
  switch (rule.op) {
    case "lt":
      return left < right
    case "lte":
      return left <= right
    case "gt":
      return left > right
    case "gte":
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
  mode: z.literal("expanding"),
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
  coverage: z.enum(["complete", "cancelled"]),
  stitchedNetProfitPct: z.number().nullable(),
  stitchedStern: z.number(),
  stitchedCalmar: z.number().nullable(),
})

export type WfoResultSummary = z.infer<typeof wfoResultSummarySchema>

export function defaultWfoConfig(
  propertiesRef: Record<string, PineInputValue>,
): Omit<WfoConfig, "dimensions" | "exclusions" | "fixedInputs" | "booleanPrePass"> {
  return {
    mode: "expanding",
    cadence: "month",
    minTrainMonths: 6,
    score: "stern",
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
  if (cadence === "week") {
    // Weeks start Monday 00:00 UTC.
    const dayStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
    const dow = new Date(dayStart).getUTCDay()
    const monday = dayStart - ((dow + 6) % 7) * DAY_MS
    return monday >= ms ? monday : monday + 7 * DAY_MS
  }
  if (cadence === "month") {
    const first = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)
    return first >= ms ? first : addMonthsMs(first, 1)
  }
  const quarterStartMonth = Math.floor(date.getUTCMonth() / 3) * 3
  const first = Date.UTC(date.getUTCFullYear(), quarterStartMonth, 1)
  return first >= ms ? first : addMonthsMs(first, 3)
}

/** The cadence boundary strictly after `ms` (ms is on a boundary). */
export function nextCadenceBoundary(ms: number, cadence: WfoCadence): number {
  if (cadence === "week") {
    return ms + 7 * DAY_MS
  }
  return addMonthsMs(ms, cadence === "month" ? 1 : 3)
}

export interface WfoFold {
  readonly index: number
  readonly trainStartMs: number
  /** Fold boundary: train is bars before this, OOS starts here. */
  readonly boundaryMs: number
  /** Exclusive OOS end (the next boundary, or just past the last bar). */
  readonly oosEndExclusiveMs: number
  /** The last OOS bar's open time. */
  readonly oosLastBarMs: number
  readonly trainBarCount: number
  readonly oosBarCount: number
  readonly partial: boolean
}

export type WfoFoldBuild =
  | {
      readonly status: "ok"
      readonly folds: readonly WfoFold[]
      /** Where measurement actually ends, after a dropped tail. */
      readonly effectiveEndMs: number
      readonly droppedTail: boolean
    }
  | { readonly status: "too-short"; readonly spanMonths: number; readonly neededMonths: number }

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
    return { status: "too-short", spanMonths: 0, neededMonths: minTrainMonths }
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
      status: "too-short",
      spanMonths: Math.round(spanMonths * 10) / 10,
      neededMonths: minTrainMonths + (cadence === "week" ? 0.25 : cadence === "month" ? 1 : 3),
    }
  }
  const boundaries: number[] = []
  for (let b = firstBoundary; b <= w1; b = nextCadenceBoundary(b, cadence)) {
    boundaries.push(b)
  }
  const folds: WfoFold[] = []
  let droppedTail = false
  let effectiveEndMs = w1
  boundaries.forEach((boundary, i) => {
    const isLast = i === boundaries.length - 1
    const oosEndExclusive = isLast ? w1 + 1 : (boundaries[i + 1] as number)
    if (isLast && w1 - boundary + barMs < DAY_MS) {
      // An OOS window under a day carries no measurement; the drop is
      // disclosed as the effective data end instead of faking a fold.
      droppedTail = true
      effectiveEndMs = boundary - 1
      return
    }
    const trainBars = candles.filter((candle) => candle.time >= w0 && candle.time < boundary)
    const oosBars = candles.filter(
      (candle) => candle.time >= boundary && candle.time < oosEndExclusive,
    )
    if (oosBars.length === 0) {
      return
    }
    const nominalEnd = nextCadenceBoundary(boundary, cadence)
    const partial = isLast && w1 - boundary + barMs < (nominalEnd - boundary) / 2
    folds.push({
      index: folds.length,
      trainStartMs: w0,
      boundaryMs: boundary,
      oosEndExclusiveMs: oosEndExclusive,
      oosLastBarMs: oosBars[oosBars.length - 1]?.time ?? boundary,
      trainBarCount: trainBars.length,
      oosBarCount: oosBars.length,
      partial,
    })
  })
  if (folds.length === 0) {
    const spanMonths = (w1 - w0) / (30.4375 * DAY_MS)
    return {
      status: "too-short",
      spanMonths: Math.round(spanMonths * 10) / 10,
      neededMonths: minTrainMonths + (cadence === "week" ? 0.25 : cadence === "month" ? 1 : 3),
    }
  }
  return { status: "ok", folds, effectiveEndMs, droppedTail }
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

export interface LinearValues {
  readonly values: number[]
  /** True when the default was not on the step grid and was inserted. */
  readonly defaultInserted: boolean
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

export type WfoInputKind = "int" | "float" | "categorical" | "bool" | "fixed"

export function classifyInput(type: string, hasOptions: boolean): WfoInputKind {
  if (type === "integer") {
    return "int"
  }
  if (type === "float") {
    return "float"
  }
  if (type === "bool") {
    return "bool"
  }
  if (type === "string" && hasOptions) {
    return "categorical"
  }
  return "fixed"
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
  if (typeof input.defaultValue === "boolean") {
    return "bool"
  }
  if (input.options !== undefined && input.options.length > 0) {
    return "categorical"
  }
  if (typeof input.defaultValue === "string") {
    return "fixed"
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

export interface WfoSpaceAudit {
  readonly combinations: number
  readonly totalEvaluations: number
  readonly errors: readonly string[]
  readonly warnings: readonly string[]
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
    errors.push("no-dimensions")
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

// ---------------------------------------------------------------------------
// Candidate enumeration and selection (deterministic total order)

export interface WfoCandidate {
  /** Varied values only, keyed by input id. */
  readonly varied: Readonly<Record<string, PineInputValue>>
  /** The full input record the run used (base inputs + varied). */
  readonly inputs: Readonly<Record<string, PineInputValue>>
  /** Position of each varied value in its dimension's value list,
   * in dimension order — the tie-break tuple. */
  readonly tuple: readonly number[]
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
    dimension.values.forEach((value, valueIndex) => {
      varied[dimension.inputId] = value
      tuple[depth] = valueIndex
      walk(depth + 1)
    })
  }
  walk(0)
  return candidates
}

export interface WfoScoredCandidate {
  readonly candidate: WfoCandidate
  /** The selection score; undefined is possible for Calmar (no
   * drawdown to divide by) and ranks below every defined score. */
  readonly score: number | undefined
  readonly closedTrades: number
  readonly errored: boolean
}

export type WfoSelectionOutcome = "selected" | "gate-blocked" | "score-undefined" | "failed"

export interface WfoSelection {
  readonly outcome: WfoSelectionOutcome
  /** The best candidate by the total order, when any run succeeded. */
  readonly best: WfoScoredCandidate | undefined
}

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
    return { outcome: "failed", best: undefined }
  }
  const best = rankCandidates(viable)[0] as WfoScoredCandidate
  if (scoreKind === "calmar" && best.score === undefined) {
    // Every candidate's score is undefined (an undefined score ranks
    // below every defined one, so the best being undefined means all
    // are): there is nothing defensible to select, gate or no gate.
    return { outcome: "score-undefined", best }
  }
  if (gate && !(best.score !== undefined && best.score > 0)) {
    return { outcome: "gate-blocked", best }
  }
  return { outcome: "selected", best }
}

// ---------------------------------------------------------------------------
// Stitching: fold returns chained onto the run's initial capital

export type WfoStitchSegment =
  | {
      readonly kind: "measured"
      /** The fold run's full equity curve (the slice is taken here). */
      readonly equity: readonly PineEquityPoint[]
      readonly startMs: number
      readonly endExclusiveMs: number
      /** Bar times inside the window, for folds whose slice is empty. */
      readonly barTimes: readonly number[]
    }
  | { readonly kind: "flat"; readonly barTimes: readonly number[] }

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
    if (segment.kind === "flat" || segment.equity.length === 0) {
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

// ---------------------------------------------------------------------------
// Records

/** The fold/OOS metrics a record carries; null is "not available",
 * because a record is JSON and undefined does not survive it. */
export interface WfoMetricsSummary {
  readonly netProfit: number
  readonly netProfitPct: number | null
  readonly grossProfit: number
  readonly grossLoss: number
  readonly profitFactor: number | null
  readonly closedTrades: number
  readonly winRatePct: number | null
  readonly maxDrawdown: number | null
  readonly maxDrawdownPct: number | null
  readonly stern: number
  readonly calmar: number | null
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
  "passed" | "off" | "blocked" | "score-undefined" | "failed" | "train-too-short"

export interface WfoFoldRecord {
  readonly index: number
  readonly trainStartMs: number
  readonly trainEndMs: number
  readonly oosStartMs: number
  readonly oosEndMs: number
  readonly candidateCount: number
  readonly candidatesErrored: number
  /** The winner's full input record (all inputs, not only varied). */
  readonly winnerInputs: Readonly<Record<string, PineInputValue>> | null
  readonly winnerVaried: Readonly<Record<string, PineInputValue>>
  readonly trainScore: number | null
  readonly gate: WfoFoldGate
  readonly oos: WfoMetricsSummary | null
  /** Net funding for the fold's counted trades; null = not covered. */
  readonly funding: number | null
  readonly trades: readonly PineTradeView[]
  readonly partial: boolean
}

export interface WfoRunRecord {
  readonly configHash: string
  readonly createdAtMs: number
  readonly strategyTitle: string
  readonly scriptSourceHash: string
  readonly symbol: string
  readonly timeframe: string
  readonly dataSource: string
  readonly dataStartMs: number
  readonly dataEndMs: number
  readonly barCount: number
  readonly config: WfoConfig
  readonly coverage: "complete" | "cancelled"
  readonly foldsTotal: number
  readonly folds: readonly WfoFoldRecord[]
  readonly stitchedEquity: readonly PineEquityPoint[]
  readonly stitchedTrades: readonly PineTradeView[]
  readonly stitched: WfoMetricsSummary
  /** The static defaults result: its own class, never merged. */
  readonly staticResult: WfoMetricsSummary
  readonly staticTrades: number
  readonly funding: {
    readonly total: number | null
    readonly foldsCovered: number
    readonly foldsTotal: number
  }
  readonly device: { readonly poolSize: number; readonly probeMs: number; readonly wallMs: number }
  readonly droppedTail: boolean
}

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

const wfoFoldRecordSchema = z.object({
  index: z.number(),
  trainStartMs: z.number(),
  trainEndMs: z.number(),
  oosStartMs: z.number(),
  oosEndMs: z.number(),
  candidateCount: z.number(),
  candidatesErrored: z.number(),
  winnerInputs: z.record(z.string(), pineInputValueSchema).nullable(),
  winnerVaried: z.record(z.string(), pineInputValueSchema),
  trainScore: z.number().nullable(),
  gate: z.enum(["passed", "off", "blocked", "score-undefined", "failed", "train-too-short"]),
  oos: wfoMetricsSummarySchema.nullable(),
  funding: z.number().nullable(),
  trades: z.array(pineTradeViewSchema),
  partial: z.boolean(),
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
  coverage: z.enum(["complete", "cancelled"]),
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
})

/** Per-dimension winner distribution across the measured folds. */
export function winnerDistribution(
  folds: readonly WfoFoldRecord[],
  dimensions: readonly WfoDimension[],
): readonly {
  inputId: string
  entries: readonly { value: PineInputValue; folds: number }[]
  modalShare: number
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
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null"
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`).join(",")}}`
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

export interface WfoRunIdentity {
  readonly scriptSource: string
  readonly symbol: string
  readonly timeframe: string
  readonly firstBarMs: number
  readonly lastBarMs: number
  readonly barCount: number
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
    }),
  )
}

/** A script using unseeded randomness cannot honour the
 * reproducibility contract; the scan is a heuristic and says so. */
export function sourceUsesRandomness(source: string): boolean {
  return source.includes("math.random(")
}
