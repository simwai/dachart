import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { buildGraphicsItems } from '../apps/web/src/pine/script-graphics.js'

// Regression: Support Resistance Channels anchors every channel box
// one bar past the last bar with extend.both. The graphics layer
// used to drop all six boxes (the right edge had no candle time) and
// ignored the extend flags, so the study ran but drew nothing.
describe('SRC through the app graphics layer', () => {
  it('keeps all six channel boxes', async () => {
    const source = readFileSync(
      new URL(
        '../apps/web/src/pine/free-pack/support-resistance-channels-ltb.pine',
        import.meta.url,
      ),
      'utf8',
    )
    const lines = readFileSync(
      join(homedir(), 'workspace/tv-clone/engine-test/candles_btcusdt_1h.csv'),
      'utf8',
    )
      .trim()
      .split('\n')
      .slice(1)
    const candles = lines.map((ln) => {
      const [time, open, high, low, close, volume] = ln.split(',')
      return {
        time: Date.parse(time),
        open: +open,
        high: +high,
        low: +low,
        close: +close,
        volume: +volume,
      }
    })
    const result = await runPineScript(
      {
        protocolVersion: 1,
        source,
        symbol: 'BTCUSDT',
        timeframe: '60',
        candles,
        inputs: {},
      },
      { libraries: {} },
    )
    expect(result.drawings).toHaveLength(6)
    const built = buildGraphicsItems(result.drawings, result.series, result.fills, candles)
    const boxes = built.items.filter((item) => item.kind === 'box')
    expect(boxes).toHaveLength(6)
    for (const box of boxes) {
      if (box.kind === 'box') {
        expect(box.extendLeft).toBe(true)
        expect(box.extendRight).toBe(true)
      }
    }
  }, 60_000)
})
