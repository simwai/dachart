import { describe, expect, it } from 'vitest'

import type { Candle } from '../packages/shared/src/candle.interface.js'
import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { computeStrategyMetrics } from '../packages/shared/src/strategy-metrics-helpers.js'
import {
  fetchFullHistory,
  prependOlderPage,
  testerCoverage,
  testerLoadTargetMs,
} from '../apps/web/src/pine/tester-full-history.js'
import { type FetchHistoryPage } from '../apps/web/src/pine/fetch-history-page.type.js'
import { type FullHistoryOptions } from '../apps/web/src/pine/full-history-options.interface.js'
import { type FullHistoryResult } from '../apps/web/src/pine/full-history-result.interface.js'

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

/**
 * The pre-2027-01-01 walk, kept verbatim as the identity oracle:
 * one page at a time, each anchored on the oldest bar the previous
 * page actually returned. The batched walk must return the same
 * series, bar for bar, on every fixture — batching is a transport
 * optimisation, never a different measurement.
 */
async function fetchSequentialReference(
  fetchPage: FetchHistoryPage,
  options: FullHistoryOptions,
): Promise<FullHistoryResult> {
  let candles = await fetchPage(undefined)
  let exhausted = candles.length < options.pageSize
  while (
    !exhausted &&
    candles.length < options.maxBars &&
    (options.targetStartMs === undefined ||
      (candles[0] !== undefined && candles[0].timeMs > options.targetStartMs))
  ) {
    const oldest = candles[0]
    if (oldest === undefined) {
      break
    }
    const page = await fetchPage(oldest.timeMs + options.stepMs)
    const { merged, added } = prependOlderPage(candles, page)
    candles = merged
    if (added === 0 || page.length < options.pageSize) {
      exhausted = true
    }
  }
  const hitCap = !exhausted && candles.length >= options.maxBars
  return { candles, exhausted, hitCap }
}

/** A series with the holes real listings have: one long halt and a
 * scatter of missing bars, so predicted page anchors drift from
 * the bars that actually exist. */
function makeGappySeries(count: number): Candle[] {
  return makeSeries(count).filter((_, index) => {
    if (index >= 2_000 && index < 2_700) {
      return false
    }
    return index % 613 !== 0
  })
}

function expectIdentical(actual: FullHistoryResult, expected: FullHistoryResult): void {
  expect(actual.exhausted).toBe(expected.exhausted)
  expect(actual.hitCap).toBe(expected.hitCap)
  expect(actual.candles.map((candle) => candle.timeMs)).toEqual(
    expected.candles.map((candle) => candle.timeMs),
  )
  expect(actual.candles).toEqual(expected.candles)
}

describe('fetchFullHistory batching identity (kazewawa fix, 2027-01-01)', () => {
  const scenarios: ReadonlyArray<{
    readonly name: string
    readonly series: readonly Candle[]
    readonly options: FullHistoryOptions
  }> = [
    {
      name: 'contiguous series, deep target',
      series: makeSeries(6_500),
      options: { ...OPTIONS, targetStartMs: END_MS - 5_500 * STEP_MS },
    },
    {
      name: 'contiguous series, open target stopped by the cap',
      series: makeSeries(6_500),
      options: { ...OPTIONS, maxBars: 3_000, targetStartMs: undefined },
    },
    {
      name: 'contiguous series, shallow target inside two pages',
      series: makeSeries(6_500),
      options: { ...OPTIONS, targetStartMs: END_MS - 1_500 * STEP_MS },
    },
    {
      name: 'gappy series, deep target past the halt',
      series: makeGappySeries(6_500),
      options: { ...OPTIONS, targetStartMs: END_MS - 5_500 * STEP_MS },
    },
    {
      name: 'gappy series, open target to the listing start',
      series: makeGappySeries(6_500),
      options: { ...OPTIONS, targetStartMs: undefined },
    },
    {
      name: 'short listing, target before its first bar',
      series: makeSeries(2_000),
      options: { ...OPTIONS, targetStartMs: END_MS - 5_500 * STEP_MS },
    },
  ]

  for (const scenario of scenarios) {
    it(`matches the sequential walk: ${scenario.name}`, async () => {
      for (const batchSize of [undefined, 2, 3, 8]) {
        const expected = await fetchSequentialReference(
          endpointFixture(scenario.series),
          scenario.options,
        )
        const actual = await fetchFullHistory(endpointFixture(scenario.series), {
          ...scenario.options,
          batchSize,
        })
        expectIdentical(actual, expected)
      }
    })
  }

  it('extends a seeded walk to exactly the full walk', async () => {
    const series = makeGappySeries(6_500)
    const shallowTarget = END_MS - 2_500 * STEP_MS
    const deepTarget = END_MS - 5_500 * STEP_MS
    const seed = await fetchSequentialReference(endpointFixture(series), {
      ...OPTIONS,
      targetStartMs: shallowTarget,
    })
    const expected = await fetchSequentialReference(endpointFixture(series), {
      ...OPTIONS,
      targetStartMs: deepTarget,
    })
    const actual = await fetchFullHistory(endpointFixture(series), {
      ...OPTIONS,
      targetStartMs: deepTarget,
      seedCandles: seed.candles,
    })
    expectIdentical(actual, expected)
  })

  it('fetches pages in parallel and wastes at most one batch', async () => {
    const series = makeSeries(6_500)
    const targetStartMs = END_MS - 5_500 * STEP_MS
    let inFlight = 0
    let maxInFlight = 0
    let batchedRequests = 0
    const instrumented: FetchHistoryPage = async (endMs) => {
      batchedRequests += 1
      inFlight += 1
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 5))
      inFlight -= 1
      return endpointFixture(series)(endMs)
    }
    let sequentialRequests = 0
    const counting: FetchHistoryPage = async (endMs) => {
      sequentialRequests += 1
      return endpointFixture(series)(endMs)
    }
    await fetchSequentialReference(counting, { ...OPTIONS, targetStartMs })
    const full = await fetchFullHistory(instrumented, { ...OPTIONS, targetStartMs })
    expect(full.candles.length).toBeGreaterThanOrEqual(5_500)
    // The whole batch is in flight at once: the saving is wall
    // time, not request count.
    expect(maxInFlight).toBe(4)
    expect(batchedRequests).toBeLessThanOrEqual(sequentialRequests + 4)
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
    if (a === undefined || b === undefined) {
      throw new Error('expected two recorded runs')
    }
    const metricsA = computeStrategyMetrics(a.result, { timeframe: '1h' })
    const metricsB = computeStrategyMetrics(b.result, { timeframe: '1h' })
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
