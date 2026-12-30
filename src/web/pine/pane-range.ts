import type { ITimeScaleApi, Time, UTCTimestamp } from "lightweight-charts"

/**
 * The pane stack's range-sync currency: a visible window in epoch
 * seconds. The stack used to copy logical (bar-index) ranges between
 * the main chart and the sub-pane charts, but the two sides' index
 * bases diverge — the main chart renders the live market series,
 * which history backfill prepends older bars to, while a sub-pane's
 * series is built from its run's frozen candle snapshot, so the same
 * logical range denotes different times in each chart and a deep pan
 * pushed the sub-pane's window past its series' end (the MACD line
 * ending mid-pane). Series points are time-keyed from each run's own
 * candles, so a time window aligns every pane regardless of how many
 * bars each side holds.
 */
export interface VisibleTimeRange {
  readonly from: number
  readonly to: number
}

type TimeScaleLike = Pick<ITimeScaleApi<Time>, "getVisibleRange" | "setVisibleRange">

/** The chart's visible window as epoch seconds, or null before it has one. */
export function readVisibleTimeRange(timeScale: TimeScaleLike): VisibleTimeRange | null {
  const range = timeScale.getVisibleRange()
  if (!range) {
    return null
  }
  const from = range.from as number
  const to = range.to as number
  return Number.isFinite(from) && Number.isFinite(to) ? { from, to } : null
}

export function applyVisibleTimeRange(timeScale: TimeScaleLike, range: VisibleTimeRange): void {
  timeScale.setVisibleRange({
    from: range.from as UTCTimestamp,
    to: range.to as UTCTimestamp,
  })
}

/** Copy the source chart's visible window onto the target chart. */
export function syncVisibleTimeRange(
  source: TimeScaleLike,
  target: TimeScaleLike,
): VisibleTimeRange | null {
  const range = readVisibleTimeRange(source)
  if (range) {
    applyVisibleTimeRange(target, range)
  }
  return range
}

/**
 * Whether the window's left edge sits within `edgeBars` bars of the
 * first loaded bar — the history-edge signal that pages in older
 * bars. Bar spacing comes from the series itself (its first two
 * candles), so the check follows whatever source and timeframe the
 * pane runs, the way the logical check it replaces followed the main
 * chart's own index base.
 */
export function isNearHistoryEdge(
  range: VisibleTimeRange,
  candles: readonly { readonly timeMs: number }[],
  edgeBars: number,
): boolean {
  const first = candles[0]
  if (!first) {
    return false
  }
  const second = candles[1]
  if (!second) {
    return range.from * 1000 <= first.timeMs
  }
  const barSeconds = (second.timeMs - first.timeMs) / 1000
  if (barSeconds <= 0) {
    return false
  }
  return range.from <= first.timeMs / 1000 + edgeBars * barSeconds
}

/**
 * The window a sub-pane last settled on — always one the parent's
 * sync applied (a pan of the pane itself reaches it that way too:
 * the parent hands the adopted window back to every pane). A data
 * apply restores it instead of scrolling to the pane's own
 * real-time edge:
 * the unconditional scroll yanked the pane away from the stack's
 * window on every study re-run and emitted a range change outside
 * the parent's echo guard, which the parent then pushed into the
 * main chart as if it were user input — the two charts fought.
 * Before anything has settled (the first applies), there is no
 * window to restore: the caller leaves the chart's default window
 * alone and the parent hands the fresh pane the stack's window,
 * which settles it.
 */
export class SettledPaneRange {
  private _range: VisibleTimeRange | null = null

  settle(range: VisibleTimeRange | null): void {
    if (range) {
      this._range = range
    }
  }

  settled(): VisibleTimeRange | null {
    return this._range
  }
}

/**
 * The window a chart whose series spans [firstSec, lastSec]
 * actually lands on when handed `range`: a window reaching past
 * the series' end is shifted back by the overshoot, span
 * preserved — the live chart's window routinely ends one bar past
 * a sub-pane's run snapshot (the snapshot holds closed bars only,
 * the live series also the forming one), and the chart library
 * snaps the handed window onto its own series the same way. A
 * window wider than the series covers it whole. Callers compare a
 * chart's reported window against this to tell a handed window's
 * own echo from a window the user actually moved to.
 */
export function clampVisibleTimeRange(
  range: VisibleTimeRange,
  firstSec: number,
  lastSec: number,
): VisibleTimeRange {
  const span = range.to - range.from
  if (span >= lastSec - firstSec) {
    return { from: firstSec, to: lastSec }
  }
  if (range.to > lastSec) {
    return { from: lastSec - span, to: lastSec }
  }
  if (range.from < firstSec) {
    return { from: firstSec, to: firstSec + span }
  }
  return range
}
