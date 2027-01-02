// Regression pin for the house closed-candle rule on the HTF path:
// request.security must not repaint. The bundled engine resolves
// lookahead per Pine-version profile (v3 and later default to
// lookahead_off) and advances HTF values only over completed HTF
// bars; nothing else in the suite runs a security call, so a future
// engine upgrade could silently flip the semantics and every HTF
// script would start reading the forming bar. This test pins the
// behaviour through the app's own runner, plus the one deliberate
// exception: a script that explicitly passes barmerge.lookahead_on
// gets it honoured as written -- that is the author's choice, the
// same boundary TradingView draws, and the pin documents it instead
// of pretending the engine overrides it.

import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'

// 48 hourly bars from 2026-01-05T00:00Z (a Monday, so the 4h periods
// align to 00/04/08... UTC). The close of hour i is 100 + i, so every
// bar's close and every aggregated 4h close is identifiable by
// value: the 4h bar covering hours 4k..4k+3 closes at 100 + (4k+3).
const BAR_COUNT = 48
const START_MS = Date.UTC(2026, 0, 5, 0, 0, 0)

function candles(): PineCandle[] {
  return Array.from({ length: BAR_COUNT }, (_, i) => ({
    time: START_MS + i * 3_600_000,
    open: 100 + i,
    high: 101 + i,
    low: 99 + i,
    close: 100 + i,
    volume: 10,
  }))
}

function run(source: string): PineRunResult {
  return runPineScript({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source,
    symbol: 'BTCUSDT',
    timeframe: '60',
    candles: candles(),
    inputs: {},
  })
}

/** The plotted values of the run's only series; na reads as null. */
function values(result: PineRunResult): Array<number | null> {
  const series = result.series.find((candidate) => candidate.title === 'sec')
  if (!series) throw new Error('the probe series is missing from the run result')
  return series.data.map((point) => (point === null ? null : point.value))
}

/** Close of the 4h bar that ends with hour `lastHour` of its period. */
function htfClose(lastHour: number): number {
  return 100 + lastHour
}

describe('request.security lookahead pin', () => {
  it('delivers only completed HTF bars under the v5 default (lookahead off)', () => {
    const result = run(`//@version=5
indicator("Security Pin Default", overlay=true)
v = request.security(syminfo.tickerid, "240", close)
plot(v, "sec")
`)
    expect(result.errors).toEqual([])
    const delivered = values(result)
    expect(delivered).toHaveLength(BAR_COUNT)
    for (let i = 0; i < BAR_COUNT; i++) {
      const periodEndHour = i - (i % 4) + 3
      if (i < 3) {
        // No 4h bar has completed yet: na, never the forming bar.
        expect(delivered[i]).toBeNull()
      } else {
        // The value is the close of the last 4h bar whose period has
        // ended -- during hours 4k..4k+3 that is the bar ending at
        // 4k-1 once hour 4k+3 itself closes the period, so within a
        // period the delivered value is the PREVIOUS period's close
        // until the period's final chart bar, and it must never
        // equal the forming period's close before that bar.
        const lastCompletedEnd = i % 4 === 3 ? periodEndHour : periodEndHour - 4
        expect(delivered[i]).toBe(htfClose(lastCompletedEnd))
        if (i % 4 !== 3) {
          expect(delivered[i]).not.toBe(htfClose(periodEndHour))
        }
      }
    }
    // The delivered value changes only where a 4h period ends.
    for (let i = 1; i < BAR_COUNT; i++) {
      if (delivered[i] !== delivered[i - 1]) {
        expect(i % 4).toBe(3)
      }
    }
  })

  it("honours an explicit barmerge.lookahead_on as written (author's choice)", () => {
    const result = run(`//@version=5
indicator("Security Pin On", overlay=true)
v = request.security(syminfo.tickerid, "240", close, barmerge.gaps_off, barmerge.lookahead_on)
plot(v, "sec")
`)
    expect(result.errors).toEqual([])
    const delivered = values(result)
    expect(delivered).toHaveLength(BAR_COUNT)
    for (let i = 0; i < BAR_COUNT; i++) {
      // The forming period's eventual close is visible from the
      // period's first bar: that is exactly the future leak
      // lookahead_on asks for, pinned so the boundary stays a
      // documented author decision, not an engine accident.
      expect(delivered[i]).toBe(htfClose(i - (i % 4) + 3))
    }
  })
})
