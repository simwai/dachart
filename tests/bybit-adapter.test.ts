import { describe, expect, it } from 'vitest'

import {
  bybitCandlesForTimeframe,
  nativeBybitTimeframe,
  toUnifiedSymbol,
} from '../apps/server/src/data/bybit-adapter.js'
import type { Candle } from '../packages/shared/src/candle.interface.js'

describe('toUnifiedSymbol', () => {
  it('maps USDT ids to the USDT-margined perpetual', () => {
    expect(toUnifiedSymbol('BTCUSDT')).toBe('BTC/USDT:USDT')
    expect(toUnifiedSymbol('ETHUSDT')).toBe('ETH/USDT:USDT')
  })

  it('maps USDC ids to the USDC-margined perpetual', () => {
    // The bare id is not a CCXT market; without this mapping the
    // pair cannot be fetched at all.
    expect(toUnifiedSymbol('BTCUSDC')).toBe('BTC/USDC:USDC')
  })

  it('passes other ids through unchanged', () => {
    expect(toUnifiedSymbol('BTCUSD')).toBe('BTCUSD')
  })
})

describe('nativeBybitTimeframe', () => {
  it('aggregates the ladder step Bybit has no native interval for', () => {
    // CCXT answers a native 3h request with an empty series; the
    // adapter must build 3h from 1h instead of serving no data.
    expect(nativeBybitTimeframe('3h')).toBe('1h')
  })

  it('leaves native intervals untouched', () => {
    for (const timeframe of ['1m', '15m', '1h', '2h', '4h', '6h', '12h', '1d', '1w', '1M']) {
      expect(nativeBybitTimeframe(timeframe)).toBe(timeframe)
    }
  })
})

describe('bybitCandlesForTimeframe', () => {
  const hour = 3_600_000
  const bar = (index: number): Candle => ({
    timeMs: index * hour,
    open: 100 + index,
    high: 110 + index,
    low: 90 + index,
    close: 105 + index,
    volume: 10 + index,
    symbolId: 'BTCUSDT',
    timeframe: '1h',
    source: 'bybit',
  })

  it('builds 3h bars from 1h bars with summed volume', () => {
    const out = bybitCandlesForTimeframe([0, 1, 2, 3, 4, 5].map(bar), '3h')
    expect(out).toHaveLength(2)
    expect(out[0]).toMatchObject({
      timeMs: 0,
      open: 100,
      high: 112,
      low: 90,
      close: 107,
      volume: 33,
      timeframe: '3h',
    })
    expect(out[1]).toMatchObject({ timeMs: 3 * hour, open: 103, close: 110, volume: 42 })
  })

  it('passes native-timeframe candles through unchanged', () => {
    const bars = [bar(0), bar(1)]
    expect(bybitCandlesForTimeframe(bars, '1h')).toBe(bars)
  })
})
