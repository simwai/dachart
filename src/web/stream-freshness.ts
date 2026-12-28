import type { StreamState } from "./stores/market-store"

/**
 * Per-symbol stream freshness for the pane toolbar's live dot. The
 * socket's global state says nothing about one symbol: a quiet pair
 * can stop ticking while every other symbol streams on, so the dot
 * is judged from the last tick of the pane's own stream.
 */

/** A symbol counts as live while its last tick is at most this old. */
export const TICK_FRESHNESS_MS = 10_000

/**
 * The freshness check needs about a second of resolution, so the
 * tick map is rewritten at most once per second per symbol instead
 * of on every tick of a busy pair.
 */
export const TICK_RECORD_MIN_INTERVAL_MS = 1_000

export type SymbolStreamStatus = "live" | "stale" | "stream"

/** Records a tick for one stream key; other keys are never touched. */
export function recordTickAt(
  current: ReadonlyMap<string, number>,
  key: string,
  nowMs: number,
): ReadonlyMap<string, number> {
  const previous = current.get(key)
  if (previous !== undefined && nowMs - previous < TICK_RECORD_MIN_INTERVAL_MS) {
    return current
  }
  const next = new Map(current)
  next.set(key, nowMs)
  return next
}

export function symbolStreamStatus(
  streamState: StreamState,
  lastTickAtMs: number | undefined,
  nowMs: number,
): SymbolStreamStatus {
  if (streamState !== "live") {
    return "stream"
  }
  if (lastTickAtMs === undefined || nowMs - lastTickAtMs > TICK_FRESHNESS_MS) {
    return "stale"
  }
  return "live"
}
