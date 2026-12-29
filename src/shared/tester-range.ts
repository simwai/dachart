import { z } from "zod"

import type { PineCandle, PineOpenPositionView, PineRunResult, PineTradeView } from "./pine.js"

/**
 * The Strategy Tester's time-range selection, persisted per strategy
 * instance in the layout (and carried into share snapshots) so a
 * result always travels with the window it was measured over. The
 * default is the full range: an absent selection is "all".
 */
export const testerRangePresetSchema = z.enum(["all", "1y", "6m", "3m", "1m", "custom"])

export type TesterRangePreset = z.infer<typeof testerRangePresetSchema>

const DATE_INPUT_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export const testerRangeSelectionSchema = z.object({
  preset: testerRangePresetSchema,
  /** Custom window bounds as date-input values (YYYY-MM-DD, UTC). */
  from: z.string().regex(DATE_INPUT_PATTERN).optional(),
  to: z.string().regex(DATE_INPUT_PATTERN).optional(),
})

export type TesterRangeSelection = z.infer<typeof testerRangeSelectionSchema>

export const DEFAULT_TESTER_RANGE: TesterRangeSelection = { preset: "all" }

export const TESTER_RANGE_PRESETS: readonly { id: TesterRangePreset; label: string }[] = [
  { id: "all", label: "All" },
  { id: "1y", label: "1Y" },
  { id: "6m", label: "6M" },
  { id: "3m", label: "3M" },
  { id: "1m", label: "1M" },
  { id: "custom", label: "Custom" },
]

/** A resolved window in epoch ms; an undefined bound is open. */
export interface TesterRangeWindow {
  readonly startMs: number | undefined
  readonly endMs: number | undefined
  readonly isFull: boolean
}

export const FULL_TESTER_WINDOW: TesterRangeWindow = {
  startMs: undefined,
  endMs: undefined,
  isFull: true,
}

export type TesterRangeResolution =
  | { readonly status: "ok"; readonly window: TesterRangeWindow }
  | { readonly status: "invalid"; readonly message: string }

export interface TesterDataBounds {
  readonly startMs: number
  readonly endMs: number
}

/** The span a run's bars cover, which presets anchor to. */
export function testerDataBounds(
  candles: readonly PineCandle[] | undefined,
): TesterDataBounds | undefined {
  const first = candles?.[0]
  const last = candles?.[candles.length - 1]
  if (first === undefined || last === undefined) {
    return undefined
  }
  return { startMs: first.time, endMs: last.time }
}

function subtractCalendar(ms: number, years: number, months: number): number {
  const date = new Date(ms)
  date.setUTCFullYear(date.getUTCFullYear() - years)
  date.setUTCMonth(date.getUTCMonth() - months)
  return date.getTime()
}

function dateInputToMs(value: string, endOfDay: boolean): number | undefined {
  const ms = Date.parse(`${value}T00:00:00.000Z`)
  if (Number.isNaN(ms)) {
    return undefined
  }
  return endOfDay ? ms + 86_400_000 - 1 : ms
}

/**
 * Resolve a selection against the run's data span. Presets anchor to
 * the last bar, never to the wall clock, so a range means the same
 * thing on every re-open of the layout. A custom selection without
 * both dates, or with its start after its end, is invalid: callers
 * surface the message and keep the last valid window rather than
 * presenting numbers for a window nobody picked.
 */
/**
 * The invalid-range messages resolveTesterWindow reports. The web
 * layer injects its localized texts; the defaults are the original
 * English wording, so non-web callers see no change.
 */
export interface TesterRangeMessages {
  pickBothDates: string
  unreadableDates: string
  startAfterEnd: string
}

const DEFAULT_RANGE_MESSAGES: TesterRangeMessages = {
  pickBothDates: "Pick both a start and an end date.",
  unreadableDates: "Those dates could not be read.",
  startAfterEnd: "Start date is after end date.",
}

export function resolveTesterWindow(
  selection: TesterRangeSelection | undefined,
  bounds: TesterDataBounds | undefined,
  messages: TesterRangeMessages = DEFAULT_RANGE_MESSAGES,
): TesterRangeResolution {
  const preset = selection?.preset ?? "all"
  if (preset === "all") {
    return { status: "ok", window: FULL_TESTER_WINDOW }
  }
  if (preset === "custom") {
    const from = selection?.from
    const to = selection?.to
    if (from === undefined || to === undefined || from === "" || to === "") {
      return { status: "invalid", message: messages.pickBothDates }
    }
    const startMs = dateInputToMs(from, false)
    const endMs = dateInputToMs(to, true)
    if (startMs === undefined || endMs === undefined) {
      return { status: "invalid", message: messages.unreadableDates }
    }
    if (startMs > endMs) {
      return { status: "invalid", message: messages.startAfterEnd }
    }
    return { status: "ok", window: { startMs, endMs, isFull: false } }
  }
  if (bounds === undefined) {
    return { status: "ok", window: FULL_TESTER_WINDOW }
  }
  const startMs =
    preset === "1y"
      ? subtractCalendar(bounds.endMs, 1, 0)
      : preset === "6m"
        ? subtractCalendar(bounds.endMs, 0, 6)
        : preset === "3m"
          ? subtractCalendar(bounds.endMs, 0, 3)
          : subtractCalendar(bounds.endMs, 0, 1)
  return { status: "ok", window: { startMs, endMs: bounds.endMs, isFull: false } }
}

/** Whether an entry time falls in the window; bounds are inclusive. */
export function isEntryInWindow(entryTimeMs: number, window: TesterRangeWindow): boolean {
  if (window.startMs !== undefined && entryTimeMs < window.startMs) {
    return false
  }
  if (window.endMs !== undefined && entryTimeMs > window.endMs) {
    return false
  }
  return true
}

export function filterTradesToWindow(
  trades: readonly PineTradeView[],
  window: TesterRangeWindow,
): readonly PineTradeView[] {
  if (window.isFull) {
    return trades
  }
  return trades.filter((trade) => isEntryInWindow(trade.entryTimeMs, window))
}

function openPositionInWindow(
  openPosition: PineOpenPositionView | undefined,
  window: TesterRangeWindow,
): PineOpenPositionView | undefined {
  if (openPosition === undefined || window.isFull) {
    return openPosition
  }
  return openPosition.entryTimeMs !== undefined &&
    !isEntryInWindow(openPosition.entryTimeMs, window)
    ? undefined
    : openPosition
}

/**
 * The run as measured over a window. The range is applied to the
 * finished run, never to the candles the engine saw, so indicators
 * keep their full warm-up: their values at the window's first bar are
 * the full run's values there. Only trades whose ENTRY falls inside
 * the window are counted -- a position opened before the window and
 * closed inside it is excluded, entry and all. The engine summary is
 * dropped because it describes the full run; the metrics are
 * recomputed from the filtered trades and the window's equity slice.
 * The full window returns the run untouched, so the default "All"
 * reproduces the un-ranged numbers exactly.
 */
export function filterResultToWindow(
  result: PineRunResult,
  window: TesterRangeWindow,
): PineRunResult {
  if (window.isFull) {
    return result
  }
  return {
    ...result,
    trades: filterTradesToWindow(result.trades, window),
    equity: result.equity.filter(
      (point) =>
        (window.startMs === undefined || point.timeMs >= window.startMs) &&
        (window.endMs === undefined || point.timeMs <= window.endMs),
    ),
    summary: undefined,
    openPosition: openPositionInWindow(result.openPosition, window),
  }
}

/** The bars inside the window; feeds window-scoped figures (Buy & Hold). */
export function candlesInWindow(
  candles: readonly PineCandle[] | undefined,
  window: TesterRangeWindow,
): readonly PineCandle[] | undefined {
  if (candles === undefined || window.isFull) {
    return candles
  }
  return candles.filter(
    (candle) =>
      (window.startMs === undefined || candle.time >= window.startMs) &&
      (window.endMs === undefined || candle.time <= window.endMs),
  )
}

const MONTH_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

/**
 * The label text for a range label, supplied by the caller so this
 * shared module stays free of any locale system: the web app injects
 * its translations, the server and tests keep the English default.
 */
export interface TesterRangeLabelText {
  readonly all: string
  /** The already-pluralized "N trade(s)" text for the label's count. */
  readonly tradesLabel: string
  readonly formatMonthYear: (ms: number) => string
}

/**
 * The header label for a measured window: the window itself plus the
 * trade count it produced, so a screenshot of the tester can never
 * hide that its numbers cover less than the full history. Without
 * injected text the label is the original English one.
 */
export function formatTesterRangeLabel(
  window: TesterRangeWindow,
  tradeCount: number,
  text?: TesterRangeLabelText,
): string {
  const trades = text?.tradesLabel ?? (tradeCount === 1 ? "1 trade" : `${tradeCount} trades`)
  if (window.isFull || window.startMs === undefined || window.endMs === undefined) {
    return `${text?.all ?? "All"} · ${trades}`
  }
  const formatMonthYear = text?.formatMonthYear ?? ((ms: number) => MONTH_YEAR.format(ms))
  return `${formatMonthYear(window.startMs)} – ${formatMonthYear(window.endMs)} · ${trades}`
}

/** A timestamp as a date-input value (YYYY-MM-DD, UTC). */
export function toDateInputValue(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}
