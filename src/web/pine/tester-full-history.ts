import type { Candle } from "../../shared/candle.js"
import { resolveTesterWindow, type TesterRangeSelection } from "../../shared/tester-range.js"
import { type TesterRangeWindow } from "../../shared/tester-range-window.js"

/**
 * The Strategy Tester's own history loading. A tester run must not
 * depend on how much history the chart happens to have preloaded:
 * the same strategy over the same range produced different numbers
 * depending on how far the user had scrolled, because the run fed on
 * the chart's series. The tester therefore pages the candles
 * endpoint itself, from the newest bar backwards, until the
 * selected range is covered, the source runs out of bars, or the
 * series cap stops the walk -- and reports which of the three ended
 * it, so a shortfall is a stated fact, never a silent one.
 */

/** One page of the candles endpoint: the newest page (no end), or
 * the page of bars ending at endMs (the endpoint's `end` anchor). */
export type FetchHistoryPage = (endMs: number | undefined) => Promise<readonly Candle[]>

export interface FullHistoryResult {
  readonly candles: readonly Candle[]
  /** The source ran out of bars: a page came back short or empty,
   * so the first bar is the listing start, not a loading limit. */
  readonly exhausted: boolean
  /** The walk stopped at the series cap with older bars remaining. */
  readonly hitCap: boolean
}

export interface FullHistoryOptions {
  /** Bars per endpoint page (the endpoint's own limit). */
  readonly pageSize: number
  /** Bar duration of the pane's timeframe. */
  readonly stepMs: number
  /** Oldest bar time the walk must reach; undefined = everything
   * the source holds (up to the cap). */
  readonly targetStartMs: number | undefined
  /** The series cap (the chart backfill's MAX_SERIES_BARS). */
  readonly maxBars: number
}

/** Prepend one older page: only strictly older bars join, so the
 * boundary bar a page repeats never duplicates. */
export function prependOlderPage(
  existing: readonly Candle[],
  page: readonly Candle[],
): { merged: readonly Candle[]; added: number } {
  const first = existing[0]
  if (first === undefined) {
    return { merged: page, added: page.length }
  }
  const older = page.filter((candle) => candle.timeMs < first.timeMs)
  if (older.length === 0) {
    return { merged: existing, added: 0 }
  }
  return { merged: [...older, ...existing], added: older.length }
}

export async function fetchFullHistory(
  fetchPage: FetchHistoryPage,
  options: FullHistoryOptions,
): Promise<FullHistoryResult> {
  let candles = await fetchPage(undefined)
  let exhausted = candles.length < options.pageSize
  while (
    !exhausted &&
    candles.length < options.maxBars &&
    (options.targetStartMs === undefined ||
      (candles[0] !== undefined && candles[0].timeMs > options.targetStartMs))
  ) {
    const oldest = candles[0]
    if (oldest === undefined) {
      break
    }
    const page = await fetchPage(oldest.timeMs + options.stepMs)
    const { merged, added } = prependOlderPage(candles, page)
    candles = merged
    if (added === 0 || page.length < options.pageSize) {
      exhausted = true
    }
  }
  const hitCap = !exhausted && candles.length >= options.maxBars
  return { candles, exhausted, hitCap }
}

/**
 * The oldest bar a tester load must reach for a selection, anchored
 * the way the tester itself resolves its window: presets anchor to
 * the newest bar, a custom range starts at its own first date, and
 * "all" has no floor (load everything). An unreadable custom range
 * also loads everything -- the tester keeps showing its last valid
 * window, and full history covers it either way.
 */
export function testerLoadTargetMs(
  selection: TesterRangeSelection | undefined,
  latestMs: number,
): number | undefined {
  const resolution = resolveTesterWindow(selection, { startMs: 0, endMs: latestMs })
  if (resolution.status !== "ok") {
    return undefined
  }
  return resolution.window.startMs
}

export interface TesterCoverage {
  /** First and last bar the run actually measured over. */
  readonly fromMs: number
  readonly toMs: number
  readonly barCount: number
  /** The window's requested start, when the selection names one. */
  readonly requestedFromMs: number | undefined
  /** The source holds no bars at or before the requested start:
   * the run covers less than was asked, and the header says so. */
  readonly shortfall: boolean
}

/**
 * What a finished tester run actually covered, against the window it
 * was asked to measure. The shortfall is measured against the
 * window's start, never against the loaded series: a preset window
 * that starts before the listing is a shortfall even when every bar
 * the source holds was loaded.
 */
export function testerCoverage(
  candles: readonly Candle[],
  window: TesterRangeWindow,
): TesterCoverage | undefined {
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (first === undefined || last === undefined) {
    return undefined
  }
  return {
    fromMs: first.timeMs,
    toMs: last.timeMs,
    barCount: candles.length,
    requestedFromMs: window.startMs,
    shortfall: window.startMs !== undefined && first.timeMs > window.startMs,
  }
}
