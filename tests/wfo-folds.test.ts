import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { buildFolds } from '../packages/shared/src/wfo.js'

const DAY_MS = 86_400_000
const START_MS = Date.UTC(2024, 0, 1)

// WFO-FIX-1's candle axis: 400 daily bars, bar 0 = 2024-01-01 UTC,
// bar 399 = 2025-02-03 UTC. The price path only needs to be
// deterministic here; the run-level fixture lives in wfo-run.test.ts.
function dailyCandles(count: number): PineCandle[] {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + 20 * Math.sin(i / 25) + i * 0.02
    return {
      time: START_MS + i * DAY_MS,
      open: close,
      high: close * 1.01,
      low: close * 0.99,
      close,
      volume: 1_000,
    }
  })
}

describe('buildFolds (expanding, calendar boundaries)', () => {
  it("produces the fixture's three folds with a partial final fold", () => {
    const built = buildFolds(dailyCandles(400), 'quarter', 6)
    expect(built.status).toBe('ok')
    if (built.status !== 'ok') {
      return
    }
    expect(built.folds).toHaveLength(3)
    const [first, second, third] = built.folds
    expect(first).toMatchObject({
      index: 0,
      trainStartMs: START_MS,
      boundaryMs: Date.UTC(2024, 6, 1),
      trainBarCount: 182,
      oosBarCount: 92,
      oosEndExclusiveMs: Date.UTC(2024, 9, 1),
      oosLastBarMs: START_MS + 273 * DAY_MS,
      partial: false,
    })
    expect(second).toMatchObject({
      index: 1,
      boundaryMs: Date.UTC(2024, 9, 1),
      trainBarCount: 274,
      oosBarCount: 92,
      oosEndExclusiveMs: Date.UTC(2025, 0, 1),
      partial: false,
    })
    expect(third).toMatchObject({
      index: 2,
      boundaryMs: Date.UTC(2025, 0, 1),
      trainBarCount: 366,
      oosBarCount: 34,
      oosLastBarMs: START_MS + 399 * DAY_MS,
      partial: true,
    })
    expect(built.droppedTail).toBe(false)
  })

  it('expands: every fold trains from the series start and folds chain', () => {
    const built = buildFolds(dailyCandles(400), 'month', 3)
    expect(built.status).toBe('ok')
    if (built.status !== 'ok') {
      return
    }
    expect(built.folds.length).toBeGreaterThan(3)
    for (const fold of built.folds) {
      expect(fold.trainStartMs).toBe(START_MS)
    }
    for (let i = 1; i < built.folds.length; i += 1) {
      expect(built.folds[i]?.boundaryMs).toBe(built.folds[i - 1]?.oosEndExclusiveMs)
      expect(built.folds[i]?.trainBarCount).toBeGreaterThan(built.folds[i - 1]?.trainBarCount ?? 0)
    }
  })

  it('refuses a series too short for the minimum train plus one step', () => {
    const built = buildFolds(dailyCandles(100), 'quarter', 6)
    expect(built.status).toBe('too-short')
    if (built.status === 'too-short') {
      expect(built.neededMonths).toBe(9)
      expect(built.spanMonths).toBeGreaterThan(0)
    }
  })

  it('refuses an empty series', () => {
    expect(buildFolds([], 'month', 6)).toEqual({
      status: 'too-short',
      spanMonths: 0,
      neededMonths: 6,
    })
  })

  // Regression for the 2027-01-01 optimiser freeze: the fold counts
  // used to come from two full filter scans per fold, which over the
  // tester's full-history window (10,881 bars, monthly cadence) meant
  // ~1.2M visits through the app's reactive proxy array and seconds
  // of blocked main thread. The counts now come from index math over
  // the ascending series; this test pins the counts to the scan
  // semantics on a full-history-sized, irregular series (weekend
  // gaps and a duplicated timestamp included), so the fast path can
  // never quietly drift from the measured one.
  it('counts a full-history-sized irregular series exactly as the scan did', () => {
    const fourHoursMs = 4 * 3_600_000
    const startMs = Date.UTC(2022, 0, 14)
    const candles: PineCandle[] = []
    for (let i = 0; i < 10_881; i += 1) {
      // Skip every 97th bar (a gap) and duplicate every 211th bar's
      // timestamp (an exchange re-send), so the series is ascending
      // but not uniform.
      if (i % 97 === 96) {
        continue
      }
      const time = startMs + i * fourHoursMs
      const close = 100 + (i % 50)
      candles.push({ time, open: close, high: close, low: close, close, volume: 1 })
      if (i % 211 === 210) {
        candles.push({ time, open: close, high: close, low: close, close, volume: 1 })
      }
    }
    const built = buildFolds(candles, 'month', 6)
    expect(built.status).toBe('ok')
    if (built.status !== 'ok') {
      return
    }
    expect(built.folds.length).toBeGreaterThan(40)
    const w0 = candles[0]?.time ?? 0
    for (const fold of built.folds) {
      const train = candles.filter((c) => c.time >= w0 && c.time < fold.boundaryMs)
      const oos = candles.filter(
        (c) => c.time >= fold.boundaryMs && c.time < fold.oosEndExclusiveMs,
      )
      expect(fold.trainBarCount).toBe(train.length)
      expect(fold.oosBarCount).toBe(oos.length)
      expect(fold.oosLastBarMs).toBe(oos[oos.length - 1]?.time)
    }
  })

  // The freeze half of the same regression, which the counts test
  // above cannot see: the scan version produced identical counts,
  // so a revert to per-fold scans would pass every correctness
  // pin while reintroducing the seconds-long phone freeze (in the
  // app each visit crosses Vue's reactive proxy traps). This pin
  // counts element reads through a Proxy: index math reads each
  // bar a bounded number of times (~2 binary searches per fold),
  // the scan read the whole series twice per fold — on this
  // fixture ≈ 950,000 reads against a bound of two per bar.
  it('reads the series by index math, never a scan per fold', () => {
    const fourHoursMs = 4 * 3_600_000
    const startMs = Date.UTC(2022, 0, 14)
    const candles: PineCandle[] = []
    for (let i = 0; i < 10_881; i += 1) {
      if (i % 97 === 96) {
        continue
      }
      const time = startMs + i * fourHoursMs
      const close = 100 + (i % 50)
      candles.push({ time, open: close, high: close, low: close, close, volume: 1 })
      if (i % 211 === 210) {
        candles.push({ time, open: close, high: close, low: close, close, volume: 1 })
      }
    }
    let elementReads = 0
    const counted = new Proxy(candles, {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && /^\d+$/.test(prop)) {
          elementReads += 1
        }
        return Reflect.get(target, prop, receiver)
      },
    })
    const built = buildFolds(counted, 'month', 6)
    expect(built.status).toBe('ok')
    expect(elementReads).toBeGreaterThan(0)
    expect(elementReads).toBeLessThan(candles.length * 2)
  })
})
