import type { Candle } from "@dachart/shared/candle.js"
import type { Drawing } from "@dachart/shared/drawing.js"
import { type PineCandle } from "@dachart/shared/pine-candle.js"

/**
 * The candle window a Pine run may see: closed bars only, and — while
 * replay is active — nothing past the replay cutoff. A run that could
 * see a later bar would compute values the trader at that moment
 * could not have known, which is the leak replay exists to prevent.
 * Every run path (pane studies, study settings, the editor and its
 * debugger) builds its candles here so the rule lives in one place.
 */
export function closedRunCandles(
  series: readonly Candle[],
  barMs: number,
  nowMs: number,
  cutoffMs: number | undefined,
): PineCandle[] {
  return series
    .filter(
      (candle) =>
        candle.timeMs + barMs <= nowMs && (cutoffMs === undefined || candle.timeMs <= cutoffMs),
    )
    .map((candle) => ({
      time: candle.timeMs,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
      volume: candle.volume,
    }))
}

/** How many entries carry a time at or before the cutoff. The series
 * is ascending, so this is also the length of the visible prefix. */
function countAtOrBefore(timesMs: readonly number[], cutoffMs: number): number {
  let lo = 0
  let hi = timesMs.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    const time = timesMs[mid]
    if (time !== undefined && time <= cutoffMs) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }
  return lo
}

/** The bars a pane shows in replay: the prefix ending at the cutoff. */
export function truncateCandles(candles: readonly Candle[], cutoffMs: number): readonly Candle[] {
  return candles.slice(
    0,
    countAtOrBefore(
      candles.map((candle) => candle.timeMs),
      cutoffMs,
    ),
  )
}

/** Index of the last bar at or before the cutoff, or -1 when the
 * cutoff precedes every bar. */
export function barIndexAtOrBefore(timesMs: readonly number[], cutoffMs: number): number {
  return countAtOrBefore(timesMs, cutoffMs) - 1
}

/** Bars still hidden behind the cutoff. */
export function barsAfterCutoff(timesMs: readonly number[], cutoffMs: number): number {
  return timesMs.length - countAtOrBefore(timesMs, cutoffMs)
}

/** The next bar time after the cutoff, or undefined at the end of the
 * loaded window. */
export function stepForwardCutoff(
  timesMs: readonly number[],
  cutoffMs: number,
): number | undefined {
  return timesMs[countAtOrBefore(timesMs, cutoffMs)]
}

/**
 * The bar time before the cutoff, never stepping behind the bar the
 * replay started on: the start is the floor, because bars before it
 * were never part of this replay.
 */
export function stepBackCutoff(
  timesMs: readonly number[],
  cutoffMs: number,
  startCutoffMs: number,
): number | undefined {
  const current = barIndexAtOrBefore(timesMs, cutoffMs)
  const previous = current > 0 ? timesMs[current - 1] : undefined
  return previous !== undefined && previous >= startCutoffMs ? previous : undefined
}

/** Bars per second at 1× speed: the base rate every speed scales. */
export const REPLAY_BASE_BARS_PER_SECOND = 1

export interface ReplaySpeed {
  readonly barsPerSecond: number
  readonly label: string
}

export const REPLAY_SPEEDS: readonly ReplaySpeed[] = [
  { barsPerSecond: 0.5, label: "0.5×" },
  { barsPerSecond: 1, label: "1×" },
  { barsPerSecond: 2, label: "2×" },
  { barsPerSecond: 5, label: "5×" },
  { barsPerSecond: 10, label: "10×" },
]

/** Timer period for a speed: one anchor bar per tick. */
export function playbackIntervalMs(barsPerSecond: number): number {
  return (REPLAY_BASE_BARS_PER_SECOND * 1000) / barsPerSecond
}

/**
 * Drawings that start after the cutoff stay hidden: their anchor is a
 * price level from a moment the replay has not reached, and drawing
 * it would leak that level onto the visible chart. A drawing that
 * starts at or before the cutoff stays, per the replay spec, even
 * where its far anchor reaches past it.
 */
export function hideDrawingsAfterCutoff(
  drawings: readonly Drawing[],
  cutoffMs: number,
): readonly Drawing[] {
  return drawings.filter((drawing) => (drawing.anchors[0]?.timeMs ?? 0) <= cutoffMs)
}
