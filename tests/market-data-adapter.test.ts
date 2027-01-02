import { err, ok, type Result } from 'super-result'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { type SymbolHit } from '../packages/shared/src/symbol-hit.interface.js'
import type { Candle } from '../packages/shared/src/candle.interface.js'
import type { CandleSource } from '../packages/shared/src/candle-schemas.js'
import { createDatabase, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { CandleStore } from '../apps/server/src/data/candle-store.js'
import { FundingStore } from '../apps/server/src/data/funding-store.js'
import { type FundingDataSource } from '../apps/server/src/data/funding-data-source.interface.js'
import type { MarketDataAdapter } from '../apps/server/src/data/market-data-adapter.interface.js'
import { SymbolSearchService } from '../apps/server/src/data/symbol-search-service.js'
import { YahooAdapter } from '../apps/server/src/data/yahoo-adapter.js'

// The yahoo client is constructed at module load inside the adapter, so
// the stub has to replace the library module itself, before the import.
const yahooStub = vi.hoisted(() => ({
  chartPayload: { quotes: [] as unknown[] },
  searchPayload: { quotes: [] as unknown[] },
  chartCalls: 0,
  lastQuotesCount: 0,
  lastChartOptions: undefined as
    { period1: Date; period2: Date; interval: string; return: string } | undefined,
}))

vi.mock('yahoo-finance2', () => ({
  default: class {
    async chart(
      _symbol: string,
      options: { period1: Date; period2: Date; interval: string; return: string },
    ): Promise<unknown> {
      yahooStub.chartCalls += 1
      yahooStub.lastChartOptions = options
      return yahooStub.chartPayload
    }

    async search(
      _query: string,
      options: { quotesCount: number; newsCount: number },
    ): Promise<unknown> {
      yahooStub.lastQuotesCount = options.quotesCount
      return yahooStub.searchPayload
    }
  },
}))

function chartQuote(day: number, close: number): Record<string, unknown> {
  return {
    date: new Date(Date.UTC(2026, 0, day)),
    open: close - 1,
    high: close + 1,
    low: close - 2,
    close,
    volume: 1_000,
  }
}

class FakeAdapter implements MarketDataAdapter {
  readonly source: CandleSource
  private readonly _candles: Result<readonly Candle[], Error>
  private readonly _hits: Result<readonly SymbolHit[], Error>
  readonly searchLimits: number[] = []

  constructor(
    source: CandleSource,
    candles: Result<readonly Candle[], Error>,
    hits: Result<readonly SymbolHit[], Error>,
  ) {
    this.source = source
    this._candles = candles
    this._hits = hits
  }

  async fetchCandles(): Promise<Result<readonly Candle[], Error>> {
    return this._candles
  }

  async searchSymbols(_query: string, limit: number): Promise<Result<readonly SymbolHit[], Error>> {
    this.searchLimits.push(limit)
    return this._hits
  }
}

class CountingAdapter implements MarketDataAdapter {
  readonly source: CandleSource = 'bybit'
  fetchCount = 0
  private _candles: Result<readonly Candle[], Error>

  constructor(candles: Result<readonly Candle[], Error>) {
    this._candles = candles
  }

  setCandles(candles: Result<readonly Candle[], Error>): void {
    this._candles = candles
  }

  async fetchCandles(): Promise<Result<readonly Candle[], Error>> {
    this.fetchCount += 1
    return this._candles
  }

  async searchSymbols(): Promise<Result<readonly SymbolHit[], Error>> {
    return ok([])
  }
}

function fakeCandle(source: CandleSource, timeMs: number, close: number): Candle {
  return {
    timeMs,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
    symbolId: source === 'bybit' ? 'BTCUSDT' : source === 'yahoo' ? 'AAPL' : 'BTC/USDT',
    timeframe: source === 'yahoo' ? '1d' : '1h',
    source,
  }
}

describe('YahooAdapter against the MarketDataAdapter contract', () => {
  it('rejects a timeframe outside the ladder, without calling Yahoo', async () => {
    const adapter = new YahooAdapter()
    yahooStub.chartCalls = 0

    const result = await adapter.fetchCandles('AAPL', '7m')

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('7m')
    }
    expect(yahooStub.chartCalls).toBe(0)
  })

  it("serves 4h by aggregating Yahoo's 60m interval (Item K)", async () => {
    const adapter = new YahooAdapter()
    const base = Date.UTC(2026, 0, 5, 0)
    yahooStub.chartPayload = {
      quotes: [0, 1, 2, 3, 4].map((i) => ({
        date: new Date(base + i * 3_600_000),
        open: 100 + i,
        high: 105 + i,
        low: 99 + i,
        close: 102 + i,
        volume: 10,
      })),
    }

    const result = await adapter.fetchCandles('AAPL', '4h')

    expect(yahooStub.lastChartOptions?.interval).toBe('60m')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toHaveLength(2)
      expect(result.value[0]?.timeframe).toBe('4h')
      expect(result.value[0]?.timeMs).toBe(base)
      expect(result.value[0]?.close).toBe(105)
      expect(result.value[0]?.volume).toBe(40)
      expect(result.value[1]?.timeMs).toBe(base + 4 * 3_600_000)
    }
  })

  it("serves 1h candles through Yahoo's 60m interval inside its retention window", async () => {
    const adapter = new YahooAdapter()
    yahooStub.chartPayload = { quotes: [chartQuote(1, 100), chartQuote(2, 101)] }

    const result = await adapter.fetchCandles('AAPL', '1h')

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toHaveLength(2)
      expect(result.value[0]).toMatchObject({ symbolId: 'AAPL', timeframe: '1h', source: 'yahoo' })
    }
    const options = yahooStub.lastChartOptions
    expect(options?.interval).toBe('60m')
    if (options) {
      const spanMs = options.period2.getTime() - options.period1.getTime()
      // Yahoo refuses hourly windows wider than ~730 days.
      expect(spanMs).toBeLessThanOrEqual(730 * 86_400_000)
      expect(spanMs).toBeGreaterThan(700 * 86_400_000)
    }
  })

  it("serves 1m candles inside Yahoo's 7-day retention window", async () => {
    const adapter = new YahooAdapter()
    yahooStub.chartPayload = { quotes: [chartQuote(1, 100)] }

    const result = await adapter.fetchCandles('AAPL', '1m')

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value[0]).toMatchObject({ timeframe: '1m', source: 'yahoo' })
    }
    const options = yahooStub.lastChartOptions
    expect(options?.interval).toBe('1m')
    if (options) {
      const spanMs = options.period2.getTime() - options.period1.getTime()
      // Yahoo refuses 1m windows wider than ~7 days; a wider ask would
      // error upstream and the pane would stay on daily bars.
      expect(spanMs).toBeLessThanOrEqual(7 * 86_400_000)
      expect(spanMs).toBeGreaterThan(6 * 86_400_000)
    }
  })

  it('serves the page of 15m bars ending at endMs through fetchCandlesBefore', async () => {
    const adapter = new YahooAdapter()
    const base = Date.UTC(2026, 0, 5, 15, 0)
    const quotes = [0, 1, 2, 3].map((index) => ({
      date: new Date(base + index * 900_000),
      open: 100,
      high: 101,
      low: 99,
      close: 100 + index,
      volume: 10,
    }))
    yahooStub.chartPayload = { quotes }

    const result = await adapter.fetchCandlesBefore('AAPL', '15m', base + 2 * 900_000, 10)

    expect(result.ok).toBe(true)
    if (result.ok) {
      // Only the bars whose bar end is at or before endMs join the page.
      expect(result.value.map((candle) => candle.close)).toEqual([100, 101])
      expect(result.value[0]?.timeframe).toBe('15m')
    }
  })

  it('returns parsed daily candles for the 1d timeframe', async () => {
    const adapter = new YahooAdapter()
    yahooStub.chartPayload = { quotes: [chartQuote(1, 100), chartQuote(2, 101)] }

    const result = await adapter.fetchCandles('AAPL', '1d')

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toHaveLength(2)
      expect(result.value[0]).toMatchObject({
        symbolId: 'AAPL',
        timeframe: '1d',
        source: 'yahoo',
        close: 100,
      })
      expect(result.value[1]?.close).toBe(101)
    }
  })

  it('keeps only the most recent candles when a limit is passed', async () => {
    const adapter = new YahooAdapter()
    yahooStub.chartPayload = {
      quotes: [chartQuote(1, 100), chartQuote(2, 101), chartQuote(3, 102)],
    }

    const result = await adapter.fetchCandles('AAPL', '1d', 2)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.close)).toEqual([101, 102])
    }
  })

  it('maps the search limit onto the Yahoo quotes cap', async () => {
    const adapter = new YahooAdapter()
    yahooStub.searchPayload = {
      quotes: [{ symbol: 'AAPL', quoteType: 'EQUITY', longname: 'Apple Inc.', shortname: 'Apple' }],
    }

    const result = await adapter.searchSymbols('apple', 7)

    expect(yahooStub.lastQuotesCount).toBe(7)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual([{ symbolId: 'AAPL', source: 'yahoo', label: 'Apple Inc.' }])
    }
  })

  it('surfaces a FUTURE search hit with its continuous label, not the front contract month', async () => {
    const adapter = new YahooAdapter()
    yahooStub.searchPayload = {
      quotes: [
        {
          symbol: 'ES=F',
          quoteType: 'FUTURE',
          longname: '',
          shortname: 'E-Mini S&P 500 Mar 27',
        },
      ],
    }

    const result = await adapter.searchSymbols('ES=F', 6)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual([
        { symbolId: 'ES=F', source: 'yahoo', label: 'S&P 500 E-mini Futures (continuous)' },
      ])
    }
  })

  it('labels an unmapped future from its Yahoo name with the contract month stripped', async () => {
    const adapter = new YahooAdapter()
    yahooStub.searchPayload = {
      quotes: [{ symbol: 'ZC=F', quoteType: 'FUTURE', longname: '', shortname: 'Corn Mar 27' }],
    }

    const result = await adapter.searchSymbols('ZC=F', 6)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual([
        { symbolId: 'ZC=F', source: 'yahoo', label: 'Corn Futures (continuous)' },
      ])
    }
  })

  it('keeps ETF hits on the plain name label (regression)', async () => {
    const adapter = new YahooAdapter()
    yahooStub.searchPayload = {
      quotes: [
        {
          symbol: 'SPY',
          quoteType: 'ETF',
          longname: 'State Street SPDR S&P 500 ETF Trust',
          shortname: 'SPDR S&P 500 ETF Trust',
        },
      ],
    }

    const result = await adapter.searchSymbols('SPY', 6)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual([
        { symbolId: 'SPY', source: 'yahoo', label: 'State Street SPDR S&P 500 ETF Trust' },
      ])
    }
  })

  it('maps chart quotes for a futures symbol onto candles under its own id', async () => {
    const adapter = new YahooAdapter()
    yahooStub.chartPayload = { quotes: [chartQuote(1, 7357), chartQuote(2, 7360)] }

    const result = await adapter.fetchCandles('ES=F', '1d')

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toHaveLength(2)
      expect(result.value[0]).toMatchObject({
        symbolId: 'ES=F',
        timeframe: '1d',
        source: 'yahoo',
        close: 7357,
      })
    }
  })

  it('refuses 1m and 3m for a futures symbol without calling Yahoo, but serves 5m', async () => {
    const adapter = new YahooAdapter()
    yahooStub.chartPayload = { quotes: [chartQuote(1, 7357)] }
    yahooStub.chartCalls = 0

    const oneMinute = await adapter.fetchCandles('ES=F', '1m')
    const threeMinute = await adapter.fetchCandles('ES=F', '3m')
    const backfill = await adapter.fetchCandlesBefore('ES=F', '1m', Date.UTC(2026, 0, 3), 10)

    expect(oneMinute.ok).toBe(false)
    expect(threeMinute.ok).toBe(false)
    expect(backfill.ok).toBe(false)
    if (!oneMinute.ok) {
      expect(oneMinute.error.message).toContain('ES=F')
    }
    expect(yahooStub.chartCalls).toBe(0)

    const fiveMinute = await adapter.fetchCandles('ES=F', '5m')
    expect(fiveMinute.ok).toBe(true)
    expect(yahooStub.chartCalls).toBe(1)
  })
})

describe('consumers against a fake MarketDataAdapter', () => {
  it('SymbolSearchService merges all sources and passes the standing limits', async () => {
    const bybit = new FakeAdapter(
      'bybit',
      ok([]),
      ok([{ symbolId: 'BTCUSDT', source: 'bybit', label: 'BTC / USDT · Perpetual' }]),
    )
    const yahoo = new FakeAdapter(
      'yahoo',
      ok([]),
      ok([{ symbolId: 'AAPL', source: 'yahoo', label: 'Apple Inc.' }]),
    )
    const binance = new FakeAdapter(
      'binance',
      ok([]),
      ok([{ symbolId: 'BTC/USDT', source: 'binance', label: 'BTC / USDT · Spot' }]),
    )
    const service = new SymbolSearchService(bybit, yahoo, [binance])

    const result = await service.search('a')

    expect(result.ok).toBe(true)
    if (result.ok) {
      // AAPL is the only prefix match for "a", so the merged ranking
      // lifts it above the two hits no local tier claims; between
      // themselves the BTC hits keep merge order (bybit before ccxt).
      expect(result.value.map((hit) => hit.symbolId)).toEqual(['AAPL', 'BTCUSDT', 'BTC/USDT'])
    }
    expect(bybit.searchLimits).toEqual([8])
    expect(yahoo.searchLimits).toEqual([6])
    expect(binance.searchLimits).toEqual([3])
  })

  it('SymbolSearchService errors only when every source fails', async () => {
    const failing = new FakeAdapter('bybit', err(new Error('down')), err(new Error('down')))
    const alsoFailing = new FakeAdapter('yahoo', err(new Error('down')), err(new Error('down')))
    const service = new SymbolSearchService(failing, alsoFailing)

    const result = await service.search('a')

    expect(result.ok).toBe(false)
  })

  it("SymbolSearchService keeps the surviving sources' hits when one fails", async () => {
    const failing = new FakeAdapter('binance', err(new Error('down')), err(new Error('down')))
    const bybit = new FakeAdapter(
      'bybit',
      ok([]),
      ok([{ symbolId: 'BTCUSDT', source: 'bybit', label: 'BTC / USDT · Perpetual' }]),
    )
    const yahoo = new FakeAdapter('yahoo', ok([]), ok([]))
    const service = new SymbolSearchService(bybit, yahoo, [failing])

    const result = await service.search('btc')

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((hit) => hit.symbolId)).toEqual(['BTCUSDT'])
    }
  })
})

describe('CandleStore against fake MarketDataAdapters', () => {
  let db: Database

  beforeAll(async () => {
    db = createDatabase(':memory:')
    await migrateDatabase(db)
  })

  it('serves crypto history through the bybit-shaped adapter and caches it', async () => {
    const now = Date.now()
    const bybit = new FakeAdapter(
      'bybit',
      ok([fakeCandle('bybit', now - 3_600_000, 100), fakeCandle('bybit', now, 101)]),
      ok([]),
    )
    const yahoo = new FakeAdapter('yahoo', ok([]), ok([]))
    const store = new CandleStore(db, bybit, yahoo)

    const result = await store.cryptoHistory('BTCUSDT', '1h', 2)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.close)).toEqual([100, 101])
      expect(result.value[0]?.source).toBe('bybit')
    }
  })

  it('refills a short cache whose newest bar is still fresh', async () => {
    const now = Date.now()
    const hour = 3_600_000
    const bybit = new CountingAdapter(
      ok([fakeCandle('bybit', now - hour, 100), fakeCandle('bybit', now, 101)]),
    )
    const yahoo = new FakeAdapter('yahoo', ok([]), ok([]))
    const store = new CandleStore(db, bybit, yahoo)

    const first = await store.cryptoHistory('ETHUSDT', '1h', 5)
    expect(first.ok).toBe(true)
    if (first.ok) {
      expect(first.value).toHaveLength(2)
    }
    expect(bybit.fetchCount).toBe(1)

    bybit.setCandles(
      ok([
        fakeCandle('bybit', now - 4 * hour, 97),
        fakeCandle('bybit', now - 3 * hour, 98),
        fakeCandle('bybit', now - 2 * hour, 99),
        fakeCandle('bybit', now - hour, 100),
        fakeCandle('bybit', now, 101),
      ]),
    )
    const second = await store.cryptoHistory('ETHUSDT', '1h', 5)

    expect(bybit.fetchCount).toBe(2)
    expect(second.ok).toBe(true)
    if (second.ok) {
      expect(second.value).toHaveLength(5)
    }
  })

  it('does not refetch a complete, fresh cache', async () => {
    const now = Date.now()
    const hour = 3_600_000
    const bars = [0, 1, 2, 3, 4].map((offset) =>
      fakeCandle('bybit', now - (4 - offset) * hour, 200 + offset),
    )
    const bybit = new CountingAdapter(ok(bars))
    const yahoo = new FakeAdapter('yahoo', ok([]), ok([]))
    const store = new CandleStore(db, bybit, yahoo)

    const first = await store.cryptoHistory('SOLUSDT', '1h', 5)
    const second = await store.cryptoHistory('SOLUSDT', '1h', 5)

    expect(bybit.fetchCount).toBe(1)
    expect(first.ok && second.ok).toBe(true)
    if (second.ok) {
      expect(second.value).toHaveLength(5)
    }
  })

  it('routes crypto history to the adapter of the requested source', async () => {
    const now = Date.now()
    const bybit = new FakeAdapter('bybit', ok([]), ok([]))
    const yahoo = new FakeAdapter('yahoo', ok([]), ok([]))
    const binance = new FakeAdapter(
      'binance',
      ok([fakeCandle('binance', now - 3_600_000, 90), fakeCandle('binance', now, 91)]),
      ok([]),
    )
    const store = new CandleStore(db, bybit, yahoo, [binance])

    const result = await store.cryptoHistory('BTC/USDT', '1h', 2, 'binance')

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.close)).toEqual([90, 91])
      expect(result.value[0]?.source).toBe('binance')
    }
  })

  it('serves stock daily history through the yahoo-shaped adapter', async () => {
    const now = Date.now()
    const bybit = new FakeAdapter('bybit', ok([]), ok([]))
    const yahoo = new FakeAdapter(
      'yahoo',
      ok([fakeCandle('yahoo', now - 86_400_000, 50), fakeCandle('yahoo', now, 51)]),
      ok([]),
    )
    const store = new CandleStore(db, bybit, yahoo)

    const result = await store.stockDailyHistory('AAPL')

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.close)).toEqual([50, 51])
      expect(result.value[0]?.source).toBe('yahoo')
    }
  })

  it('serves stock intraday history on the requested timeframe, not daily', async () => {
    const now = Date.now()
    const bybit = new FakeAdapter('bybit', ok([]), ok([]))
    const yahoo = new FakeAdapter(
      'yahoo',
      ok([fakeCandle('yahoo', now - 900_000, 60), fakeCandle('yahoo', now, 61)]),
      ok([]),
    )
    const store = new CandleStore(db, bybit, yahoo)

    const result = await store.stockHistory('MSFT', '15m', 2)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.close)).toEqual([60, 61])
      expect(result.value[0]?.source).toBe('yahoo')
      expect(result.value[0]?.timeframe).toBe('15m')
    }
  })

  it('refuses a stock timeframe Yahoo does not serve instead of fetching daily bars', async () => {
    const bybit = new FakeAdapter('bybit', ok([]), ok([]))
    const yahoo = new FakeAdapter('yahoo', ok([]), ok([]))
    const store = new CandleStore(db, bybit, yahoo)

    const result = await store.stockHistory('MSFT', '7m', 2)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('7m')
    }
  })
})

describe('FundingStore against fake funding sources', () => {
  let db: Database

  beforeAll(async () => {
    db = createDatabase(':memory:')
    await migrateDatabase(db)
  })

  class FakeFundingSource implements FundingDataSource {
    fetchCount = 0

    async fetchFundingHistory(
      _symbolId: string,
      sinceMs: number,
    ): Promise<Result<ReadonlyArray<{ timeMs: number; rate: number }>, Error>> {
      this.fetchCount += 1
      return ok([
        { timeMs: sinceMs, rate: 0.0001 },
        { timeMs: sinceMs + 28_800_000, rate: 0.0002 },
      ])
    }
  }

  it('serves and caches funding per source', async () => {
    const bitget = new FakeFundingSource()
    const store = new FundingStore(db, { bitget })
    const since = 1_700_000_000_000
    const until = since + 86_400_000

    const first = await store.history('BTC/USDT:USDT', since, until, 'bitget')
    const second = await store.history('BTC/USDT:USDT', since, until, 'bitget')

    expect(first.ok && second.ok).toBe(true)
    if (second.ok) {
      expect(second.value).toHaveLength(2)
      expect(second.value[1]?.rate).toBe(0.0002)
    }
    expect(bitget.fetchCount).toBe(1)
  })

  it('fails a source with no registered funding feed instead of returning zeroes', async () => {
    const store = new FundingStore(db, { bybit: new FakeFundingSource() })

    const result = await store.history('BTC/USDT', 0, 86_400_000, 'kraken')

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('not supplied')
    }
  })
})
