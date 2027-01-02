import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'

// Deterministic pseudo-random walk with regime shifts so channels form and break.
function makeCandles(count: number): PineCandle[] {
  let seed = 42
  const rnd = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  let price = 50000
  const candles: PineCandle[] = []
  for (let i = 0; i < count; i++) {
    const regime = Math.floor(i / 120) % 3
    const drift = regime === 0 ? 18 : regime === 1 ? -22 : 2
    const open = price
    const close = open + drift + (rnd() - 0.5) * 160
    const high = Math.max(open, close) + rnd() * 60
    const low = Math.min(open, close) - rnd() * 60
    candles.push({
      time: Date.UTC(2025, 0, 1) + i * 4 * 3_600_000,
      open,
      high,
      low,
      close,
      volume: 500 + rnd() * 5000,
    })
    price = close
  }
  return candles
}

describe('community ports', () => {
  // Regression: the shipped edition read channelBreakConfirmed in plotchar
  // (line 304) before declaring it (line 312), so the engine rejected the
  // whole script with "used before it is declared". The confirmed copies now
  // sit above the plotchar calls.
  it('Volume Sentiment Breakout Channels (AlgoAlpha edition) runs clean', () => {
    const source = readFileSync(
      new URL(
        '../apps/web/src/pine/community-ports/volume-sentiment-breakout-channels-algoalpha-fixed.pine',
        import.meta.url,
      ),
      'utf8',
    )
    const result = runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source,
      symbol: 'BTCUSDT',
      timeframe: '240',
      candles: makeCandles(800),
      inputs: {},
    })
    expect(result.errors).toEqual([])
    expect(result.series.length).toBeGreaterThan(0)
    expect(result.drawings.length).toBeGreaterThan(0)
  })
})
