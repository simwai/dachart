// The web host-data fetch: endpoint paths, market order and the
// horizon filter, with the network replaced by a recording fake.
// What is pinned is the contract pine-store's second pass relies
// on; the live endpoints are the same ones the market store reads.

import { err, ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { type CandleSeriesResponse } from '../packages/shared/src/candle-series-response.interface.js'
import type { Candle } from '../packages/shared/src/candle.interface.js'
import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { fetchPineHostData, hostSeriesPath } from '../apps/web/src/pine/pine-host-fetch'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const START_MS = Date.UTC(2026, 0, 5, 0, 0, 0)

function chartCandles(count: number): PineCandle[] {
  return Array.from({ length: count }, (_, i) => ({
    time: START_MS + i * HOUR_MS,
    open: 100 + i,
    high: 101 + i,
    low: 99 + i,
    close: 100 + i,
    volume: 10,
  }))
}

function apiCandle(timeMs: number, close: number): Candle {
  return {
    timeMs,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
    symbolId: 'AAPL',
    timeframe: '1d',
    source: 'yahoo',
  }
}

const REQUEST: PineRunRequest = {
  protocolVersion: PINE_PROTOCOL_VERSION,
  source: "indicator('x')",
  symbol: 'BTCUSDT',
  timeframe: '60',
  candles: chartCandles(48),
  inputs: {},
}

const MISSING_AAPL =
  'no data was supplied for NASDAQ:AAPL at timeframe D: what the script requested from it is na (empty for request.security_lower_tf) — call Session.provideData("NASDAQ:AAPL", "D", candles)'

describe('hostSeriesPath', () => {
  it('builds the candles endpoint paths the market store uses', () => {
    expect(hostSeriesPath('stock', 'AAPL', '1d', 250)).toBe(
      '/candles/stock?symbolId=AAPL&timeframe=1d&limit=250',
    )
    expect(hostSeriesPath('crypto', 'BTCUSDT', '4h', 100)).toBe(
      '/candles/crypto?symbolId=BTCUSDT&timeframe=4h&limit=100',
    )
  })
})

describe('fetchPineHostData', () => {
  it('fetches the named series from the stock endpoint and cuts it at the chart horizon', async () => {
    const paths: string[] = []
    const fetchSeries = async (path: string): Promise<Result<CandleSeriesResponse, Error>> => {
      paths.push(path)
      return ok({
        symbolId: 'AAPL',
        timeframe: '1d',
        candles: [0, 1, 2, 3].map((i) => apiCandle(START_MS + i * DAY_MS, 1000 + i)),
      })
    }
    const hostData = await fetchPineHostData(REQUEST, [MISSING_AAPL], undefined, fetchSeries)
    expect(paths).toHaveLength(1)
    expect(paths[0]).toContain('/candles/stock?symbolId=AAPL&timeframe=1d')
    expect(hostData.securities?.[0]?.symbol).toBe('NASDAQ:AAPL')
    // Two chart days: days 2 and 3 end past the horizon and are cut.
    expect(hostData.securities?.[0]?.candles.map((bar) => bar.close)).toEqual([1000, 1001])
  })

  it('falls back to the crypto endpoint when the stock endpoint has nothing', async () => {
    const paths: string[] = []
    const fetchSeries = async (path: string): Promise<Result<CandleSeriesResponse, Error>> => {
      paths.push(path)
      if (path.includes('/candles/stock')) {
        return err(new Error('unknown symbol'))
      }
      return ok({
        symbolId: 'AAPL',
        timeframe: '1d',
        candles: [apiCandle(START_MS, 1000)],
      })
    }
    const hostData = await fetchPineHostData(REQUEST, [MISSING_AAPL], undefined, fetchSeries)
    expect(paths.map((path) => (path.includes('crypto') ? 'crypto' : 'stock'))).toEqual([
      'stock',
      'crypto',
    ])
    expect(hostData.securities).toHaveLength(1)
  })

  it('does nothing when the run named no missing series', async () => {
    let calls = 0
    const fetchSeries = async (): Promise<Result<CandleSeriesResponse, Error>> => {
      calls += 1
      return err(new Error('must not be called'))
    }
    const hostData = await fetchPineHostData(REQUEST, [], undefined, fetchSeries)
    expect(hostData.securities).toEqual([])
    expect(calls).toBe(0)
  })
})
