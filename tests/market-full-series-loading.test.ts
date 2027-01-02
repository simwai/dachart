import { createPinia, setActivePinia } from 'pinia'
import { ok } from 'super-result'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Candle } from '../packages/shared/src/candle.interface.js'
import type { PaneState } from '../packages/shared/src/layout.js'
import { useMarketStore } from '../apps/web/src/stores/market-store.js'

// The candles endpoint behind a mock: the same page semantics the
// full-history fixture uses (no end = the newest page; an end
// anchor returns the newest page of bars ending at or before it),
// with a small delay so a second caller provably arrives while the
// first walk is still paging.
const STEP_MS = 3_600_000
const PAGE = 1_000
const END_MS = Date.UTC(2026, 11, 29, 0, 0, 0)

const mockState = vi.hoisted(() => ({
  series: [] as Candle[],
  requests: [] as Array<number | undefined>,
}))

vi.mock('../apps/web/src/api/http-client.js', () => ({
  apiUrl: (path: string): string => path,
  getJson: async (path: string) => {
    const endParam = /[?&]end=(\d+)/.exec(path)?.[1]
    const endMs = endParam === undefined ? undefined : Number(endParam)
    mockState.requests.push(endMs)
    await new Promise((resolve) => setTimeout(resolve, 5))
    const eligible =
      endMs === undefined
        ? mockState.series
        : mockState.series.filter((candle) => candle.timeMs + STEP_MS <= endMs)
    return ok({ candles: eligible.slice(Math.max(0, eligible.length - PAGE)) })
  },
}))

function makeSeries(count: number): Candle[] {
  const candles: Candle[] = []
  for (let i = 0; i < count; i += 1) {
    const timeMs = END_MS - (count - 1 - i) * STEP_MS
    candles.push({
      timeMs,
      open: 100,
      high: 101,
      low: 99,
      close: 100,
      volume: 10,
      symbolId: 'BTCUSDT',
      timeframe: '1h',
      source: 'bybit',
    })
  }
  return candles
}

function pane(): PaneState {
  return { symbolId: 'BTCUSDT', source: 'bybit', timeframe: '1h', chartType: 'candles' }
}

const SHALLOW_TARGET = END_MS - 2_500 * STEP_MS
const DEEP_TARGET = END_MS - 5_500 * STEP_MS

describe('loadFullSeries in-flight dedup and prefix reuse (kazewawa fix)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mockState.series = makeSeries(6_500)
    mockState.requests = []
  })

  it('shares one walk between overlapping callers and extends it by prefix only', async () => {
    const market = useMarketStore()
    // The deeper pick lands while the shallow walk is still paging:
    // the old store started a second walk from the newest page.
    const shallowPromise = market.loadFullSeries(undefined, pane(), SHALLOW_TARGET)
    const deepPromise = market.loadFullSeries(undefined, pane(), DEEP_TARGET)
    const [shallow, deep] = await Promise.all([shallowPromise, deepPromise])

    expect(shallow?.candles[0]?.timeMs).toBeLessThanOrEqual(SHALLOW_TARGET)
    expect(deep?.candles[0]?.timeMs).toBeLessThanOrEqual(DEEP_TARGET)
    // Exactly one walk ever fetched the newest page.
    expect(mockState.requests.filter((endMs) => endMs === undefined)).toHaveLength(1)

    // The total request count equals a single walk to the deep
    // target on a fresh store (plus at most one speculative batch):
    // the second caller fetched only the missing prefix.
    const soloRequests = mockState.requests.length
    setActivePinia(createPinia())
    mockState.requests = []
    const soloMarket = useMarketStore()
    const solo = await soloMarket.loadFullSeries(undefined, pane(), DEEP_TARGET)
    expect(solo?.candles.map((candle) => candle.timeMs)).toEqual(
      deep?.candles.map((candle) => candle.timeMs),
    )
    expect(soloRequests).toBeLessThanOrEqual(mockState.requests.length + 4)
    expect(soloRequests).toBeLessThan(mockState.requests.length * 2)
  })

  it('serves a covered deeper target from the cache without new requests', async () => {
    const market = useMarketStore()
    await market.loadFullSeries(undefined, pane(), DEEP_TARGET)
    const callsAfterDeep = mockState.requests.length
    const shallow = await market.loadFullSeries(undefined, pane(), SHALLOW_TARGET)
    expect(shallow?.candles[0]?.timeMs).toBeLessThanOrEqual(DEEP_TARGET)
    expect(mockState.requests.length).toBe(callsAfterDeep)
  })
})
