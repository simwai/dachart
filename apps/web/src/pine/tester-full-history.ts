import type { Candle } from '@dachart/shared/candle.interface.js'

import { resolveTesterWindow, type TesterRangeSelection } from '@dachart/shared/tester-range.js'

import { type TesterRangeWindow } from '@dachart/shared/tester-range-window.interface.js'

import { type FullHistoryOptions } from './full-history-options.interface.js'

import { type FullHistoryResult } from './full-history-result.interface.js'

import { type TesterCoverage } from './tester-coverage.interface.js'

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

/** Pages fetched in parallel when the caller does not say. Four
 * round trips in flight cut a deep walk's wall time to roughly a
 * quarter without flooding a phone's connection pool. */
const DEFAULT_BATCH_SIZE = 4

/**
 * Did a page land exactly where the arithmetic predicted? The page
 * a full, gap-free window returns holds pageSize bars ending at the
 * anchor's bar: newest at anchor - step, oldest at anchor -
 * pageSize * step. Anything else (a data gap, an irregular series,
 * a short page) means the next predicted anchor is no longer the
 * anchor the sequential walk would use, so prediction stops there.
 */
function pageConnects(
  page: readonly Candle[],
  anchorMs: number,
  options: FullHistoryOptions,
): boolean {
  if (page.length !== options.pageSize) {
    return false
  }
  const newest = page[page.length - 1]
  const oldest = page[0]
  return (
    newest !== undefined &&
    oldest !== undefined &&
    newest.timeMs === anchorMs - options.stepMs &&
    oldest.timeMs === anchorMs - options.pageSize * options.stepMs
  )
}

/**
 * How many pages the remaining distance to the target can still
 * need, so a shallow target does not speculatively fetch a full
 * batch. Each page reaches (pageSize - 1) new bars back: the page
 * repeats the boundary bar, which the merge drops.
 */
function pagesWorthFetching(candles: readonly Candle[], options: FullHistoryOptions): number {
  const limit = Math.max(1, options.batchSize ?? DEFAULT_BATCH_SIZE)
  if (options.targetStartMs === undefined) {
    return limit
  }
  const oldest = candles[0]
  if (oldest === undefined) {
    return 1
  }
  const spanMs = oldest.timeMs - options.targetStartMs
  if (spanMs <= 0) {
    return 0
  }
  const reachMs = (options.pageSize - 1) * options.stepMs
  if (reachMs <= 0) {
    return 1
  }
  return Math.min(limit, Math.ceil(spanMs / reachMs))
}

export async function fetchFullHistory(
  fetchPage: FetchHistoryPage,
  options: FullHistoryOptions,
): Promise<FullHistoryResult> {
  let candles: readonly Candle[] = options.seedCandles ?? []
  let exhausted = false
  if (options.seedCandles === undefined) {
    candles = await fetchPage(undefined)
    exhausted = candles.length < options.pageSize
  }
  // The walk this replaces fetched one page at a time, each anchored
  // on the oldest bar actually returned. That anchoring is what
  // makes the result exact on gappy series, so batching may only
  // merge a page at the very anchor the sequential walk would have
  // used at that point. Anchors ahead of the current oldest are
  // arithmetic (anchor_k = oldest + step - (k-1) * (pageSize-1) *
  // step) and stay exact while every merged page connects exactly;
  // the first page that misses its prediction is still merged (it
  // was fetched at the true anchor) but ends batching, and the rest
  // of the walk goes one page at a time. The series a batch walk
  // returns is therefore the series the sequential walk returns,
  // bar for bar; pages fetched speculatively past a stop are the
  // only waste, bounded by one batch per load.
  let batching = true
  const shouldContinue = (): boolean =>
    !exhausted &&
    candles.length < options.maxBars &&
    (options.targetStartMs === undefined ||
      (candles[0] !== undefined && candles[0].timeMs > options.targetStartMs))
  while (shouldContinue()) {
    const oldest = candles[0]
    if (oldest === undefined) {
      break
    }
    if (!batching) {
      const page = await fetchPage(oldest.timeMs + options.stepMs)
      const { merged, added } = prependOlderPage(candles, page)
      candles = merged
      if (added === 0 || page.length < options.pageSize) {
        exhausted = true
      }
      continue
    }
    const batchCount = pagesWorthFetching(candles, options)
    if (batchCount <= 1) {
      batching = false
      continue
    }
    const anchors: number[] = []
    for (let k = 1; k <= batchCount; k += 1) {
      anchors.push(
        oldest.timeMs + options.stepMs - (k - 1) * (options.pageSize - 1) * options.stepMs,
      )
    }
    const pages = await Promise.all(anchors.map((anchor) => fetchPage(anchor)))
    for (let index = 0; index < pages.length; index += 1) {
      if (!shouldContinue()) {
        break
      }
      const page = pages[index]
      const anchor = anchors[index]
      if (page === undefined || anchor === undefined) {
        break
      }
      const { merged, added } = prependOlderPage(candles, page)
      candles = merged
      if (added === 0 || page.length < options.pageSize) {
        exhausted = true
        break
      }
      if (!pageConnects(page, anchor, options)) {
        batching = false
        break
      }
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
  if (resolution.status !== 'ok') {
    return undefined
  }
  return resolution.window.startMs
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
