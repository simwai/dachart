import type { Candle } from './candle.interface.js'

/**
 * Traditional Renko bricks from closes (the pilot's source; TV's
 * default is Close too). Brick prices are synthetic: a brick says the
 * close travelled one box, not that price traded at a precise time.
 * Brick times are synthetic too — sequential slots at the source
 * series' step from its first bar — because the chart's range
 * fitting assumes a uniform time step; stamping bricks with their
 * (sparse, irregular) source-bar times would leave the fitted
 * window nearly empty. Display only (D3): nothing here ever feeds
 * the engine, the tester or alerts.
 *
 * Reversal rule (classic Renko): after an up brick, the first down
 * brick needs the close to fall two boxes from the last brick's
 * close; continuation bricks need one.
 */

/** One source bar can gap across many boxes; the cap keeps a single
 * bar from flooding the series with synthetic bricks. */
export const MAX_BRICKS_PER_BAR = 50

export function buildRenkoBricks(candles: readonly Candle[], boxSize: number): Candle[] {
  const first = candles[0]
  if (!first || !(boxSize > 0)) {
    return []
  }
  const bricks: Candle[] = []
  const stepMs = candles.length > 1 ? Math.max(1, (candles[1]?.timeMs ?? 0) - first.timeMs) : 60_000
  // Anchor the grid on a whole box multiple so the brick levels are
  // stable when earlier history loads in later.
  let level = Math.floor(first.close / boxSize) * boxSize
  let direction: 1 | -1 | 0 = 0

  const emit = (bar: Candle, open: number, close: number, slots: number): void => {
    bricks.push({
      ...bar,
      timeMs: first.timeMs + bricks.length * stepMs,
      open,
      high: Math.max(open, close),
      low: Math.min(open, close),
      close,
      volume: bar.volume / Math.max(1, slots),
    })
  }

  for (const bar of candles.slice(1)) {
    const close = bar.close
    // Count this bar's bricks first: their synthetic times share the
    // bar's own interval, so the count must be known before emitting.
    const planned: Array<readonly [number, number]> = []
    let simLevel: number = level
    let simDirection: 1 | -1 | 0 = direction
    const plan = (open: number, next: number): void => {
      planned.push([open, next] as const)
      simLevel = next
    }
    while (planned.length < MAX_BRICKS_PER_BAR) {
      if (simDirection >= 0 && close >= simLevel + boxSize) {
        plan(simLevel, simLevel + boxSize)
        simDirection = 1
      } else if (simDirection <= 0 && close <= simLevel - boxSize) {
        plan(simLevel, simLevel - boxSize)
        simDirection = -1
      } else if (simDirection === 1 && close <= simLevel - 2 * boxSize) {
        // The reversal brick spans the retraced box plus one more:
        // it opens one box back and closes two boxes back.
        plan(simLevel - boxSize, simLevel - 2 * boxSize)
        simDirection = -1
      } else if (simDirection === -1 && close >= simLevel + 2 * boxSize) {
        plan(simLevel + boxSize, simLevel + 2 * boxSize)
        simDirection = 1
      } else {
        break
      }
    }
    for (const [open, next] of planned) {
      emit(bar, open, next, planned.length)
    }
    level = simLevel
    direction = simDirection
  }
  return bricks
}

/** The unpinned default: 1% of the last close (TradingView's
 * Percentage (LTP) default), rounded to two significant digits so
 * the box reads as a deliberate number, not float noise. */
export function defaultRenkoBoxSize(lastClose: number): number {
  if (!(lastClose > 0)) {
    return 1
  }
  const raw = lastClose * 0.01
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)))
  const step = magnitude / 10
  return Math.round(raw / step) * step
}
