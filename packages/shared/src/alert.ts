import type { Candle } from "./candle.js"

export type AlertCondition = "crosses_above" | "crosses_below"

// A cross is read off two consecutive closes: the earlier close must sit
// on or behind the level and the later one strictly past it. A later
// close that lands exactly on the level has arrived at it, not crossed
// it, so it does not fire.
export function crossedLevel(
  condition: AlertCondition,
  level: number,
  previousClose: number,
  latestClose: number,
): boolean {
  if (condition === "crosses_above") {
    return previousClose <= level && latestClose > level
  }
  return previousClose >= level && latestClose < level
}

/**
 * The anti-spam ceiling on script alerts: at most this many may be
 * active for one user at once. Price alerts stay uncapped because they
 * cost a comparison; a script alert costs a full script run per minute.
 */
export const MAX_ACTIVE_SCRIPT_ALERTS = 50

/**
 * Script alerts run over at most this many closed candles. The bound
 * keeps a per-minute server run cheap and covers the lookback of any
 * realistic indicator; a script needing more history than this is a
 * chart tool, not an alert.
 */
export const SCRIPT_ALERT_HISTORY_LIMIT = 500

export interface ClosedPair {
  readonly previous: Candle
  readonly latest: Candle
}

// The forming bar is excluded by its end time: a candle counts as closed
// only once its full span lies in the past, so a cross can never be read
// off a bar that is still moving.
export function lastClosedPair(
  candles: readonly Candle[],
  stepMs: number,
  nowMs: number,
): ClosedPair | undefined {
  let previous: Candle | undefined
  let latest: Candle | undefined
  for (const candle of candles) {
    if (candle.timeMs + stepMs <= nowMs) {
      previous = latest
      latest = candle
    }
  }
  if (previous === undefined || latest === undefined) {
    return undefined
  }
  return { previous, latest }
}

// The closed-only prefix of a series, under the same end-time rule as
// lastClosedPair: a script run over this slice can never see, and so
// never fire on, the forming bar.
export function closedSeries(candles: readonly Candle[], stepMs: number, nowMs: number): Candle[] {
  return candles.filter((candle) => candle.timeMs + stepMs <= nowMs)
}
