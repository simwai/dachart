import { describe, expect, it } from 'vitest'

import { checkSanity, timeframeMs } from '../packages/shared/src/candle-helpers.js'
import { type Candle } from '../packages/shared/src/candle.interface.js'

function candle(timeMs: number, close: number): Candle {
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

describe('checkSanity', () => {
  it('accepts an ordered, consistent series', () => {
    const series = [candle(1_000, 100), candle(2_000, 101), candle(3_000, 102)]

    const report = checkSanity(series, 3_000)

    expect(report.allSane).toBe(true)
    expect(report.count).toBe(3)
    expect(report.lastClose).toBe(102)
  })

  it('rejects an empty series', () => {
    const report = checkSanity([], Date.now())
    expect(report.allSane).toBe(false)
    expect(report.problems).toContain('empty series')
  })

  it('rejects out-of-order timestamps and inconsistent OHLC', () => {
    const broken: Candle = { ...candle(2_000, 100), high: 90 }
    const report = checkSanity([candle(3_000, 100), broken], 3_000)
    expect(report.allSane).toBe(false)
    expect(report.problems.length).toBeGreaterThanOrEqual(2)
  })
})

describe('timeframeMs', () => {
  it('maps the supported timeframes and rejects unknown ones', () => {
    expect(timeframeMs('1m')).toBe(60_000)
    expect(timeframeMs('15m')).toBe(900_000)
    expect(timeframeMs('1h')).toBe(3_600_000)
    expect(timeframeMs('4h')).toBe(14_400_000)
    expect(timeframeMs('1d')).toBe(86_400_000)
    expect(timeframeMs('7m')).toBeUndefined()
  })
})
