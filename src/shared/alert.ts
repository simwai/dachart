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
