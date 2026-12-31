import { describe, expect, it } from 'vitest'

import type { Candle } from '../packages/shared/src/candle.js'
import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { computeStrategyMetrics } from '../packages/shared/src/strategy-metrics-helpers.js'
import {
  fetchFullHistory,
  testerCoverage,
  testerLoadTargetMs,
  type FetchHistoryPage,
} from '../apps/web/src/pine/tester-full-history.js'

const STEP_MS = 3_600_000 // 1h bars
const PAGE = 1_000
const END_MS = Date.UTC(2026, 11, 29, 0, 0, 0)

/** A synthetic series of `count` hourly bars ending at END_MS, with
 * a sine-wave close so an EMA-cross strategy trades throughout. */
function makeSeries(count: number): Candle[] {
  const candles: Candle[] = []
  for (let i = 0; i < count; i += 1) {
    const timeMs = END_MS - (count - 1 - i) * STEP_MS
    const close = 100 + 20 * Math.sin(i / 90) + 5 * Math.sin(i / 23)
    const open = 100 + 20 * Math.sin((i - 1) / 90) + 5 * Math.sin((i - 1) / 23)
    candles.push({
      timeMs,
      open,
      high: Math.max(open, close) + 0.5,
      low: Math.min(open, close) - 0.5,
      close,
      volume: 10,
      symbolId: 'BTCUSDT',
      timeframe: '1h',
      source: 'bybit',
    })
  }
  return candles
}

/** The candles endpoint as a page source: no end = the newest page;
 * an end anchor returns the newest page of bars ending at or before
 * it (the boundary bar repeats, like the real endpoint). */
function endpointFixture(series: readonly Candle[]): FetchHistoryPage {
  return async (endMs) => {
    const eligible =
      endMs === undefined ? series : series.filter((c) => c.timeMs + STEP_MS <= endMs)
    return eligible.slice(Math.max(0, eligible.length - PAGE))
  }
}

const OPTIONS = { pageSize: PAGE, stepMs: STEP_MS, maxBars: 20_000 }

describe('fetchFullHistory (Item I)', () => {
  it("covers a range far beyond the chart's 1,000-bar preload", async () => {
    const series = makeSeries(6_500)
    const targetStartMs = END_MS - 5_500 * STEP_MS
    // The chart's preload is only the first page.
    const preload = await endpointFixture(series)(undefined)
    expect(preload).toHaveLength(PAGE)

    const full = await fetchFullHistory(endpointFixture(series), {
      ...OPTIONS,
      targetStartMs,
    })
    expect(full.exhausted).toBe(false)
    expect(full.hitCap).toBe(false)
    expect(full.candles.length).toBeGreaterThanOrEqual(5_500)
    expect(full.candles[0]?.timeMs).toBeLessThanOrEqual(targetStartMs)
    // Ascending and duplicate-free despite the repeating boundary bar.
    for (let i = 1; i < full.candles.length; i += 1) {
      expect(full.candles[i]?.timeMs).toBeGreaterThan(full.candles[i - 1]?.timeMs ?? 0)
    }
  })

  it('stops at the listing start and reports exhaustion', async () => {
    const series = makeSeries(2_000)
    const full = await fetchFullHistory(endpointFixture(series), {
      ...OPTIONS,
      targetStartMs: END_MS - 5_500 * STEP_MS,
    })
    expect(full.exhausted).toBe(true)
    expect(full.candles).toHaveLength(2_000)
    expect(full.candles[0]?.timeMs).toBe(series[0]?.timeMs)
  })

  it('loads everything for an open target and stops at the cap', async () => {
    const series = makeSeries(6_500)
    const capped = await fetchFullHistory(endpointFixture(series), {
      ...OPTIONS,
      maxBars: 3_000,
      targetStartMs: undefined,
    })
    expect(capped.hitCap).toBe(true)
    expect(capped.candles.length).toBeGreaterThanOrEqual(3_000)
  })
})

describe('testerLoadTargetMs', () => {
  it("anchors presets to the newest bar and leaves 'all' open", () => {
    const latest = Date.UTC(2026, 11, 29)
    expect(testerLoadTargetMs({ preset: 'all' }, latest)).toBeUndefined()
    expect(testerLoadTargetMs({ preset: '1y' }, latest)).toBe(Date.UTC(2025, 11, 29))
    expect(testerLoadTargetMs({ preset: '3m' }, latest)).toBe(Date.UTC(2026, 8, 29))
    expect(
      testerLoadTargetMs({ preset: 'custom', from: '2024-02-03', to: '2025-01-01' }, latest),
    ).toBe(Date.UTC(2024, 1, 3))
    // An unreadable custom range loads everything rather than guessing.
    expect(testerLoadTargetMs({ preset: 'custom' }, latest)).toBeUndefined()
  })
})

describe('testerCoverage', () => {
  it('flags a shortfall when the source starts after the requested start', async () => {
    const series = makeSeries(2_000)
    const full = await fetchFullHistory(endpointFixture(series), {
      ...OPTIONS,
      targetStartMs: END_MS - 5_500 * STEP_MS,
    })
    const coverage = testerCoverage(full.candles, {
      startMs: END_MS - 5_500 * STEP_MS,
      endMs: END_MS,
      isFull: false,
    })
    expect(coverage?.shortfall).toBe(true)
    expect(coverage?.fromMs).toBe(series[0]?.timeMs)
    expect(coverage?.barCount).toBe(2_000)
  })

  it('reports no shortfall when the range is covered', async () => {
    const series = makeSeries(6_500)
    const targetStartMs = END_MS - 5_500 * STEP_MS
    const full = await fetchFullHistory(endpointFixture(series), {
      ...OPTIONS,
      targetStartMs,
    })
    const coverage = testerCoverage(full.candles, {
      startMs: targetStartMs,
      endMs: END_MS,
      isFull: false,
    })
    expect(coverage?.shortfall).toBe(false)
    expect(coverage?.barCount).toBe(full.candles.length)
  })
})

const STRATEGY_SOURCE = `//@version=5
strategy("Tester determinism fixture", overlay=true)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
if ta.crossover(fast, slow)
    strategy.entry("L", strategy.long)
if ta.crossunder(fast, slow)
    strategy.close("L")
`

function toPineCandles(candles: readonly Candle[]): PineCandle[] {
  return candles.map((candle) => ({
    time: candle.timeMs,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
  }))
}

describe('tester determinism across preload depths (Item I)', () => {
  it('produces identical trades and metrics no matter how much the chart preloaded', async () => {
    const series = makeSeries(6_500)
    const targetStartMs = END_MS - 5_500 * STEP_MS

    // Two sessions whose charts preloaded different depths; the
    // tester load must land on the same series in both.
    const runs = []
    for (const preloadDepth of [1_000, 3_000]) {
      const chartPreload = series.slice(series.length - preloadDepth)
      expect(chartPreload).toHaveLength(preloadDepth)
      const full = await fetchFullHistory(endpointFixture(series), {
        ...OPTIONS,
        targetStartMs,
      })
      const result = runPineScript({
        protocolVersion: PINE_PROTOCOL_VERSION,
        source: STRATEGY_SOURCE,
        symbol: 'BTCUSDT',
        timeframe: '60',
        candles: toPineCandles(full.candles),
        inputs: {},
      })
      runs.push({ full, result })
    }
    const [a, b] = runs
    expect(a?.full.candles).toEqual(b?.full.candles)
    expect(a?.result.trades.length).toBeGreaterThan(0)
    expect(b?.result.trades).toEqual(a?.result.trades)
    const metricsA = computeStrategyMetrics(a!.result, { timeframe: '1h' })
    const metricsB = computeStrategyMetrics(b!.result, { timeframe: '1h' })
    expect(metricsB).toEqual(metricsA)

    // And the preload-only run the old tester effectively measured
    // is a DIFFERENT (smaller) measurement -- the bug being fixed.
    const preloadOnly = runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source: STRATEGY_SOURCE,
      symbol: 'BTCUSDT',
      timeframe: '60',
      candles: toPineCandles(series.slice(series.length - 1_000)),
      inputs: {},
    })
    expect(preloadOnly.trades.length).not.toBe(a?.result.trades.length)
  })
})
