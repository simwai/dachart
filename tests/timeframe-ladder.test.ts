import { describe, expect, it } from 'vitest'

import {
  CRYPTO_TIMEFRAMES,
  resampleCandles,
  STOCK_TIMEFRAMES,
  timeframeMenuEntries,
  timeframeMs,
} from '../packages/shared/src/candle-helpers.js'
import { type Candle } from '../packages/shared/src/candle.interface.js'
import { toPineTimeframe } from '../packages/shared/src/pine.js'
import { undeclaredTimeframeError } from '../apps/server/src/data/ccxt-adapter.js'
import type { Exchange } from 'ccxt'

const LADDER = [
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '3h',
  '4h',
  '6h',
  '12h',
  '1d',
  '1w',
  '1M',
]

describe('the timeframe ladder (Items J + K)', () => {
  it('is the full standard ladder in strictly ascending order', () => {
    expect(CRYPTO_TIMEFRAMES).toEqual(LADDER)
    const steps = CRYPTO_TIMEFRAMES.map((timeframe) => timeframeMs(timeframe))
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i]).toBeGreaterThan(steps[i - 1] ?? 0)
    }
  })

  it('gives every ladder timeframe a duration and a Pine timeframe', () => {
    for (const timeframe of LADDER) {
      expect(timeframeMs(timeframe), timeframe).toBeDefined()
      expect(toPineTimeframe(timeframe), timeframe).toBeDefined()
    }
    expect(toPineTimeframe('1w')).toBe('W')
    expect(toPineTimeframe('1M')).toBe('M')
    expect(toPineTimeframe('12h')).toBe('720')
  })

  it('serves the whole ladder for stocks (native or aggregated)', () => {
    expect(STOCK_TIMEFRAMES).toEqual(LADDER)
  })

  it('keeps 4h in its sorted place in the menu, never below 1d (Item J)', () => {
    for (const source of ['bybit', 'yahoo'] as const) {
      const entries = timeframeMenuEntries(source)
      expect(entries.map((entry) => entry.timeframe)).toEqual(LADDER)
      const index = (timeframe: string): number =>
        entries.findIndex((entry) => entry.timeframe === timeframe)
      expect(index('4h')).toBeLessThan(index('1d'))
      expect(index('4h')).toBeGreaterThan(index('1h'))
      expect(entries.every((entry) => entry.served)).toBe(true)
    }
  })
})

describe('resampleCandles (Item K, Yahoo aggregation)', () => {
  function hourBar(index: number, close: number): Candle {
    const timeMs = Date.UTC(2026, 0, 5, 0) + index * 3_600_000
    return {
      timeMs,
      open: close - 1,
      high: close + 2,
      low: close - 2,
      close,
      volume: 10,
      symbolId: 'MU',
      timeframe: '1h',
      source: 'yahoo',
    }
  }

  it('aggregates 1h bars into UTC-anchored 4h OHLCV buckets', () => {
    const bars = [0, 1, 2, 3, 4, 5].map((i) => hourBar(i, 100 + i * 10))
    const out = resampleCandles(bars, '4h')
    expect(out).toHaveLength(2)
    const first = out[0]
    expect(first?.timeMs).toBe(Date.UTC(2026, 0, 5, 0))
    expect(first?.open).toBe(99) // first bar's open
    expect(first?.close).toBe(130) // fourth bar's close
    expect(first?.high).toBe(132) // max high
    expect(first?.low).toBe(98) // min low
    expect(first?.volume).toBe(40) // summed
    expect(first?.timeframe).toBe('4h')
    expect(out[1]?.timeMs).toBe(Date.UTC(2026, 0, 5, 4))
    expect(out[1]?.close).toBe(150)
  })

  it('aggregates 1m bars into 3m buckets and leaves calendar steps untouched', () => {
    const base = Date.UTC(2026, 0, 5, 10, 0)
    const bars: Candle[] = [0, 1, 2, 3].map((i) => ({
      timeMs: base + i * 60_000,
      open: 10 + i,
      high: 12 + i,
      low: 9 + i,
      close: 11 + i,
      volume: 1,
      symbolId: 'MU',
      timeframe: '1m',
      source: 'yahoo',
    }))
    const out = resampleCandles(bars, '3m')
    expect(out).toHaveLength(2)
    expect(out[0]?.timeMs).toBe(base)
    expect(out[0]?.close).toBe(13)
    expect(out[0]?.volume).toBe(3)
    const weekly = resampleCandles(bars, '1w')
    expect(weekly).toBe(bars)
  })
})

describe('undeclaredTimeframeError (Item K, CCXT availability)', () => {
  function exchangeWith(timeframes: Record<string, unknown> | undefined): Exchange {
    return { timeframes } as unknown as Exchange
  }

  it('refuses a timeframe the exchange does not declare, naming what it serves', () => {
    const error = undeclaredTimeframeError(
      exchangeWith({ '1m': {}, '1h': {} }),
      'someexchange',
      '3h',
    )
    expect(error?.message).toContain('someexchange does not serve timeframe 3h')
    expect(error?.message).toContain('1m, 1h')
  })

  it('allows declared timeframes and exchanges without a table', () => {
    expect(
      undeclaredTimeframeError(exchangeWith({ '1m': {}, '3h': {} }), 'x', '3h'),
    ).toBeUndefined()
    expect(undeclaredTimeframeError(exchangeWith({}), 'x', '3h')).toBeUndefined()
    expect(undeclaredTimeframeError(exchangeWith(undefined), 'x', '3h')).toBeUndefined()
  })
})
