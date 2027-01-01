// The server host-data service: market resolution, horizon
// filtering and supply keying, against a fake candle source that
// records what it was asked for. The service is the second pass of
// the paper and alert evaluators, so what is pinned here is the
// contract those evaluators rely on.

import { err, ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import type { Candle } from '../packages/shared/src/candle.interface.js'
import { PineHostDataService } from '../apps/server/src/data/pine-host-data-service.js'
import { type PineHostCandleSource } from '../apps/server/src/data/pine-host-candle-source.interface.js'
import { type PineHostChartContext } from '../apps/server/src/data/pine-host-chart-context.interface.js'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const START_MS = Date.UTC(2026, 0, 5, 0, 0, 0)

function candle(timeMs: number, close: number, symbolId: string, timeframe: string): Candle {
  return {
    timeMs,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
    symbolId,
    timeframe,
    source: 'yahoo',
  }
}

interface RecordedCall {
  readonly market: 'crypto' | 'stock'
  readonly symbolId: string
  readonly timeframe: string
}

class FakeCandles implements PineHostCandleSource {
  readonly calls: RecordedCall[] = []
  private readonly _stock: ReadonlyMap<string, readonly Candle[]>
  private readonly _crypto: ReadonlyMap<string, readonly Candle[]>

  constructor(
    stock: ReadonlyMap<string, readonly Candle[]>,
    crypto: ReadonlyMap<string, readonly Candle[]>,
  ) {
    this._stock = stock
    this._crypto = crypto
  }

  async cryptoHistory(
    symbolId: string,
    timeframe: string,
  ): Promise<Result<readonly Candle[], Error>> {
    this.calls.push({ market: 'crypto', symbolId, timeframe })
    const found = this._crypto.get(`${symbolId}@${timeframe}`)
    return found !== undefined ? ok(found) : err(new Error('no such crypto series'))
  }

  async stockHistory(
    symbolId: string,
    timeframe: string,
  ): Promise<Result<readonly Candle[], Error>> {
    this.calls.push({ market: 'stock', symbolId, timeframe })
    const found = this._stock.get(`${symbolId}@${timeframe}`)
    return found !== undefined ? ok(found) : err(new Error('no such stock series'))
  }
}

/** Chart: BTCUSDT 1h over two days (48 bars) — the horizon ends at START + 48h. */
const CHART: PineHostChartContext = {
  symbolId: 'BTCUSDT',
  timeframe: '1h',
  source: 'bybit',
  firstTimeMs: START_MS,
  lastTimeMs: START_MS + 47 * HOUR_MS,
}

function dailyStock(count: number): readonly Candle[] {
  return Array.from({ length: count }, (_, i) =>
    candle(START_MS + i * DAY_MS, 1000 + i, 'AAPL', '1d'),
  )
}

describe('PineHostDataService', () => {
  it('serves a stock request from the stock market, keyed by the requested spelling', async () => {
    const fake = new FakeCandles(new Map([['AAPL@1d', dailyStock(4)]]), new Map())
    const service = new PineHostDataService(fake)
    const hostData = await service.fetchSecurities(
      [{ symbol: 'NASDAQ:AAPL', timeframe: 'D' }],
      CHART,
    )
    expect(fake.calls).toEqual([{ market: 'stock', symbolId: 'AAPL', timeframe: '1d' }])
    expect(hostData.securities).toHaveLength(1)
    expect(hostData.securities?.[0]?.symbol).toBe('NASDAQ:AAPL')
    expect(hostData.securities?.[0]?.timeframe).toBe('D')
    // The chart spans two days: only the two completed daily bars
    // survive the horizon filter (day 2 and 3 end after the chart).
    expect(hostData.securities?.[0]?.candles.map((bar) => bar.close)).toEqual([1000, 1001])
  })

  it('tries crypto first for a pair-shaped symbol and never merges markets', async () => {
    const fifteen = Array.from({ length: 8 }, (_, i) =>
      candle(START_MS + i * 900_000, 200 + i, 'ETHUSDT', '15m'),
    )
    const fake = new FakeCandles(new Map(), new Map([['ETHUSDT@15m', fifteen]]))
    const service = new PineHostDataService(fake)
    const hostData = await service.fetchSecurities(
      [{ symbol: 'BINANCE:ETHUSDT', timeframe: '15' }],
      CHART,
    )
    expect(fake.calls.map((call) => call.market)).toEqual(['crypto'])
    expect(hostData.securities?.[0]?.candles).toHaveLength(8)
  })

  it('falls back to the other market only when the first returns nothing', async () => {
    const fake = new FakeCandles(new Map([['AAPL@1d', dailyStock(2)]]), new Map())
    const service = new PineHostDataService(fake)
    // AAPL is not pair-shaped, so stock answers first and crypto is
    // never consulted; an unknown symbol consults both and yields none.
    const hostData = await service.fetchSecurities(
      [
        { symbol: 'NASDAQ:AAPL', timeframe: 'D' },
        { symbol: 'NASDAQ:ZZZZ', timeframe: 'D' },
      ],
      CHART,
    )
    expect(hostData.securities).toHaveLength(1)
    expect(
      fake.calls.filter((call) => call.symbolId === 'ZZZZ').map((call) => call.market),
    ).toEqual(['stock', 'crypto'])
  })

  it("keeps the chart's own symbol in the chart's market", async () => {
    const fourHour = Array.from({ length: 12 }, (_, i) =>
      candle(START_MS + i * 4 * HOUR_MS, 300 + i, 'BTCUSDT', '4h'),
    )
    const fake = new FakeCandles(new Map(), new Map([['BTCUSDT@4h', fourHour]]))
    const service = new PineHostDataService(fake)
    const hostData = await service.fetchSecurities(
      [{ symbol: 'BINANCE:BTCUSDT', timeframe: '240' }],
      CHART,
    )
    expect(fake.calls).toEqual([{ market: 'crypto', symbolId: 'BTCUSDT', timeframe: '4h' }])
    expect(hostData.securities?.[0]?.candles).toHaveLength(12)
  })

  it('skips timeframes the app ladder cannot serve', async () => {
    const fake = new FakeCandles(new Map(), new Map())
    const service = new PineHostDataService(fake)
    const hostData = await service.fetchSecurities(
      [{ symbol: 'NASDAQ:AAPL', timeframe: '45' }],
      CHART,
    )
    expect(hostData.securities).toEqual([])
    expect(fake.calls).toEqual([])
  })
})
