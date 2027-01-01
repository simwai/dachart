import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Candle } from '../packages/shared/src/candle.interface.js'
import type { Drawing } from '../packages/shared/src/drawing.js'
import type { PaneState } from '../packages/shared/src/layout.js'
import {
  barIndexAtOrBefore,
  barsAfterCutoff,
  closedRunCandles,
  hideDrawingsAfterCutoff,
  playbackIntervalMs,
  stepBackCutoff,
  stepForwardCutoff,
  truncateCandles,
} from '../apps/web/src/pine/replay'

const HOUR = 3_600_000
const T0 = 1_700_000_000_000

function candle(timeMs: number, close = 100): Candle {
  return {
    timeMs,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
    symbolId: 'BTCUSDT',
    timeframe: '1h',
    source: 'bybit',
  }
}

function series(stepMs: number, count: number, startMs = T0): Candle[] {
  return Array.from({ length: count }, (_, i) => candle(startMs + i * stepMs, 100 + i))
}

function drawing(firstMs: number, secondMs: number): Drawing {
  return {
    id: `d-${firstMs}`,
    paneIndex: 0,
    kind: 'trendline',
    anchors: [
      { timeMs: firstMs, price: 100 },
      { timeMs: secondMs, price: 110 },
    ],
    color: '#ffffff',
  }
}

describe('closedRunCandles (the series a study run receives)', () => {
  const bars = series(HOUR, 6)

  it('keeps closed bars only when no cutoff is given', () => {
    const now = T0 + 4 * HOUR + 30 * 60_000
    const run = closedRunCandles(bars, HOUR, now, undefined)
    // Bars 0..3 are closed at `now`; bar 4 is still forming.
    expect(run.map((bar) => bar.time)).toEqual([T0, T0 + HOUR, T0 + 2 * HOUR, T0 + 3 * HOUR])
  })

  it("ends the run's candles exactly at the replay cutoff", () => {
    const now = T0 + 100 * HOUR
    const cutoff = T0 + 2 * HOUR
    const run = closedRunCandles(bars, HOUR, now, cutoff)
    expect(run.map((bar) => bar.time)).toEqual([T0, T0 + HOUR, T0 + 2 * HOUR])
    expect(run[run.length - 1]?.time).toBe(cutoff)
    expect(run.every((bar) => bar.time <= cutoff)).toBe(true)
  })

  it('hands the study nothing when the cutoff precedes the first closed bar', () => {
    const run = closedRunCandles(bars, HOUR, T0 + 100 * HOUR, T0 - HOUR)
    expect(run).toEqual([])
  })
})

describe('truncateCandles across timeframes', () => {
  it('aligns panes by timestamp, each keeping its own last bar at or before the cutoff', () => {
    const hourly = series(HOUR, 10)
    const fourHour = series(4 * HOUR, 4)
    const cutoff = T0 + 5 * HOUR + 30 * 60_000
    expect(truncateCandles(hourly, cutoff).map((bar) => bar.timeMs)).toEqual(
      [0, 1, 2, 3, 4, 5].map((i) => T0 + i * HOUR),
    )
    expect(truncateCandles(fourHour, cutoff).map((bar) => bar.timeMs)).toEqual([T0, T0 + 4 * HOUR])
  })

  it('is empty before the first bar and complete after the last', () => {
    const bars = series(HOUR, 3)
    expect(truncateCandles(bars, T0 - 1)).toEqual([])
    expect(truncateCandles(bars, T0 + 99 * HOUR)).toHaveLength(3)
  })
})

describe('cutoff stepping', () => {
  const times = series(HOUR, 5).map((bar) => bar.timeMs)

  it('indexes and counts around the cutoff', () => {
    expect(barIndexAtOrBefore(times, T0 + 2 * HOUR)).toBe(2)
    expect(barIndexAtOrBefore(times, T0 - 1)).toBe(-1)
    expect(barsAfterCutoff(times, T0 + 2 * HOUR)).toBe(2)
    expect(barsAfterCutoff(times, T0 + 4 * HOUR)).toBe(0)
  })

  it('steps forward to the next bar and stops at the end of the window', () => {
    expect(stepForwardCutoff(times, T0 + HOUR)).toBe(T0 + 2 * HOUR)
    expect(stepForwardCutoff(times, T0 + HOUR + 1)).toBe(T0 + 2 * HOUR)
    expect(stepForwardCutoff(times, T0 + 4 * HOUR)).toBeUndefined()
  })

  it('steps back but never behind the bar the replay started on', () => {
    const start = T0 + HOUR
    expect(stepBackCutoff(times, T0 + 3 * HOUR, start)).toBe(T0 + 2 * HOUR)
    expect(stepBackCutoff(times, start, start)).toBeUndefined()
  })

  it('maps speeds to timer periods on the 1 bar/second base rate', () => {
    expect(playbackIntervalMs(1)).toBe(1000)
    expect(playbackIntervalMs(0.5)).toBe(2000)
    expect(playbackIntervalMs(10)).toBe(100)
  })
})

describe('hideDrawingsAfterCutoff', () => {
  const cutoff = T0 + 2 * HOUR

  it('hides drawings that start after the cutoff and keeps the rest', () => {
    const before = drawing(T0, T0 + HOUR)
    const at = drawing(cutoff, cutoff + HOUR)
    const after = drawing(cutoff + HOUR, cutoff + 2 * HOUR)
    expect(hideDrawingsAfterCutoff([before, at, after], cutoff)).toEqual([before, at])
  })

  it('keeps a drawing that starts before the cutoff even when its far anchor passes it', () => {
    const spanning = drawing(T0, T0 + 9 * HOUR)
    expect(hideDrawingsAfterCutoff([spanning], cutoff)).toEqual([spanning])
  })
})

const harness = vi.hoisted(() => ({
  panes: [] as PaneState[],
  bars: [] as Candle[],
}))

vi.mock('../apps/web/src/stores/layout-store', () => ({
  useLayoutStore: () => ({ panes: harness.panes }),
}))

vi.mock('../apps/web/src/stores/market-store', () => ({
  useMarketStore: () => ({
    seriesFor: (): readonly Candle[] => harness.bars,
  }),
}))

import { useReplayStore } from '../apps/web/src/stores/replay-store'

describe('replay store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    harness.panes = [
      { symbolId: 'BTCUSDT', source: 'bybit', timeframe: '1h', chartType: 'candles' },
    ]
    harness.bars = series(HOUR, 5)
    vi.useFakeTimers()
  })

  it('starts at the picked bar and steps within the loaded window', () => {
    const store = useReplayStore()
    store.armPick(0)
    expect(store.mode).toBe('picking')
    store.startAt(T0 + HOUR, 0)
    expect(store.mode).toBe('active')
    expect(store.cutoffMs).toBe(T0 + HOUR)
    expect(store.canStepBack).toBe(false)
    store.stepForward()
    expect(store.cutoffMs).toBe(T0 + 2 * HOUR)
    expect(store.canStepBack).toBe(true)
    store.stepBack()
    store.stepBack()
    expect(store.cutoffMs).toBe(T0 + HOUR)
  })

  it('plays forward on the timer and pauses itself at the last bar', () => {
    const store = useReplayStore()
    store.startAt(T0 + 3 * HOUR, 0)
    store.play()
    expect(store.playing).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(store.cutoffMs).toBe(T0 + 4 * HOUR)
    vi.advanceTimersByTime(5000)
    expect(store.cutoffMs).toBe(T0 + 4 * HOUR)
    expect(store.playing).toBe(false)
  })

  it('honours the speed on the timer and stops the timer on exit', () => {
    const store = useReplayStore()
    store.startAt(T0, 0)
    store.setSpeed(2)
    store.play()
    vi.advanceTimersByTime(1000)
    expect(store.cutoffMs).toBe(T0 + 2 * HOUR)
    store.exit()
    expect(store.mode).toBe('off')
    expect(store.cutoffMs).toBeUndefined()
    vi.advanceTimersByTime(5000)
    expect(store.mode).toBe('off')
  })

  it('cancels an armed pick without a cutoff', () => {
    const store = useReplayStore()
    store.armPick(0)
    store.cancelPick()
    expect(store.mode).toBe('off')
    expect(store.cutoffMs).toBeUndefined()
  })
})
