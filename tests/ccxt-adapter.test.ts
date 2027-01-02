import { describe, expect, it, vi } from 'vitest'

import { CcxtAdapter, ccxtSymbolHits } from '../apps/server/src/data/ccxt-adapter.js'

// The fake exchange replaces the ccxt module itself: the adapter
// constructs exchanges through the library's registry, so stubbing the
// class the adapter instantiates is the only seam that exercises the
// real construction path.
const stub = vi.hoisted(() => {
  interface Behavior {
    pageCap: number
    hasFunding: boolean
    hasWatch: boolean
    // Streaming fixtures: a trade-watched venue (Kraken Futures)
    // sets hasWatch false and hasWatchTrades true and queues the
    // batches watchTrades hands out, one per call.
    hasWatchTrades?: boolean
    watchRows?: number[][]
    tradeBatches?: Array<Array<Record<string, unknown>>>
    // When set, fetchOHLCV serves exactly these rows instead of
    // the generated series (the streaming seed reads them).
    ohlcvRows?: number[][]
    markets: Record<string, Record<string, unknown>>
    // When set, fetchFundingRateHistory emulates Bitget's venue:
    // pages of 100 settlements newest first, addressed by page
    // number only, back to this floor timestamp.
    pagedFundingFloorMs?: number
  }
  const behaviors = new Map<string, Behavior>()
  const fundingCalls: Array<{
    id: string
    since: number | undefined
    limit: number | undefined
    pageNo: number | undefined
  }> = []
  return { behaviors, fundingCalls }
})

function defaultMarkets(): Record<string, Record<string, unknown>> {
  return {
    'BTC/USDT': {
      symbol: 'BTC/USDT',
      type: 'spot',
      base: 'BTC',
      quote: 'USDT',
      settle: 'USDT',
      active: true,
    },
    'BTC/USDT:USDT': {
      symbol: 'BTC/USDT:USDT',
      type: 'swap',
      base: 'BTC',
      quote: 'USDT',
      settle: 'USDT',
      linear: true,
      active: true,
    },
    'ETH/USD': {
      symbol: 'ETH/USD',
      type: 'spot',
      base: 'ETH',
      quote: 'USD',
      settle: 'USD',
      active: true,
    },
    'DOGE/EUR': {
      symbol: 'DOGE/EUR',
      type: 'spot',
      base: 'DOGE',
      quote: 'EUR',
      settle: 'EUR',
      active: true,
    },
    'BTC/USD:BTC': {
      symbol: 'BTC/USD:BTC',
      type: 'swap',
      base: 'BTC',
      quote: 'USD',
      settle: 'BTC',
      linear: false,
      active: true,
    },
  }
}

vi.mock('ccxt', () => {
  class FakeExchange {
    readonly id: string
    markets: Record<string, Record<string, unknown>> = {}
    has: Record<string, boolean> = {}
    ohlcvCalls: Array<{ since: number | undefined; limit: number | undefined }> = []

    private readonly _tradeBatches: Array<Array<Record<string, unknown>>>

    constructor(id: string) {
      this.id = id
      const behavior = stub.behaviors.get(id)
      this.markets = behavior?.markets ?? defaultMarkets()
      this.has = {
        fetchOHLCV: true,
        fetchFundingRateHistory: behavior?.hasFunding ?? true,
        watchOHLCV: behavior?.hasWatch ?? true,
        watchTrades: behavior?.hasWatchTrades ?? false,
      }
      this._tradeBatches = [...(behavior?.tradeBatches ?? [])]
    }

    async loadProxyModules(): Promise<void> {}

    async loadMarkets(): Promise<Record<string, Record<string, unknown>>> {
      return this.markets
    }

    async fetchOHLCV(
      _symbol: string,
      timeframe: string,
      since?: number,
      limit?: number,
    ): Promise<number[][]> {
      this.ohlcvCalls.push({ since, limit })
      const behavior = stub.behaviors.get(this.id)
      if (behavior?.ohlcvRows !== undefined) {
        const rows = behavior.ohlcvRows.filter((row) => since === undefined || row[0] >= since)
        return limit === undefined ? rows : rows.slice(-limit)
      }
      const step = timeframe === '1h' ? 3_600_000 : 86_400_000
      const start = since ?? 0
      const cap = behavior?.pageCap ?? 1_000
      const count = Math.min(limit ?? cap, cap)
      const rows: number[][] = []
      for (let i = 0; i < count; i += 1) {
        const time = start + i * step
        if (time > Date.now()) {
          break
        }
        const close = 100 + ((time / step) % 7)
        rows.push([time, close, close + 1, close - 1, close, 10])
      }
      return rows
    }

    async fetchFundingRateHistory(
      _symbol: string,
      since?: number,
      limit?: number,
      params?: Record<string, unknown>,
    ): Promise<Array<{ timestamp: number; fundingRate: number }>> {
      stub.fundingCalls.push({
        id: this.id,
        since,
        limit,
        pageNo: typeof params?.pageNo === 'number' ? params.pageNo : undefined,
      })
      const behavior = stub.behaviors.get(this.id)
      // Bitget's real endpoint ignores time parameters entirely, so
      // the fake paginates for that exchange even without an explicit
      // behavior: pages of 100 newest first back to a 90-day floor.
      const pagedFloor =
        behavior?.pagedFundingFloorMs ??
        (this.id === 'bitget' ? Date.now() - 90 * 86_400_000 : undefined)
      if (pagedFloor !== undefined) {
        const step = 28_800_000
        const end = Math.floor(Date.now() / step) * step
        const series: number[] = []
        for (let time = end; time >= pagedFloor; time -= step) {
          series.push(time)
        }
        const pageNo = typeof params?.pageNo === 'number' ? params.pageNo : 1
        return series
          .slice((pageNo - 1) * 100, pageNo * 100)
          .map((timestamp) => ({ timestamp, fundingRate: 0.0001 }))
      }
      const start = since ?? 0
      const rows: Array<{ timestamp: number; fundingRate: number }> = []
      const count = Math.min(limit ?? 100, 100)
      for (let i = 0; i < count; i += 1) {
        rows.push({ timestamp: start + i * 28_800_000, fundingRate: 0.0001 })
      }
      return rows
    }

    async watchOHLCV(): Promise<number[][]> {
      const behavior = stub.behaviors.get(this.id)
      return behavior?.watchRows ?? []
    }

    async watchTrades(): Promise<Array<Record<string, unknown>>> {
      return this._tradeBatches.shift() ?? []
    }

    async close(): Promise<void> {}
  }

  function make(id: string): new (options?: Record<string, unknown>) => FakeExchange {
    return class extends FakeExchange {
      constructor(options?: Record<string, unknown>) {
        super(id)
        // Emulate a spot-confined host (Binance's): when the
        // adapter pins an instance to the spot API, that instance's
        // loaded catalogue carries spot markets only — the
        // perpetuals exist solely on the unconfined instance.
        const fetchMarkets = (
          options?.options as { fetchMarkets?: { types?: string[] } } | undefined
        )?.fetchMarkets
        if (fetchMarkets?.types?.length === 1 && fetchMarkets.types[0] === 'spot') {
          this.markets = Object.fromEntries(
            Object.entries(this.markets).filter(([, market]) => market.type === 'spot'),
          )
        }
      }
    }
  }

  const rest = {
    binance: make('binance'),
    bitget: make('bitget'),
    gate: make('gate'),
    bitfinex: make('bitfinex'),
    kraken: make('kraken'),
    krakenfutures: make('krakenfutures'),
    okx: make('okx'),
  }
  return { default: { ...rest, pro: { ...rest } } }
})

function adapter(exchangeId: 'bitget' | 'kraken' | 'gate' | 'krakenfutures'): CcxtAdapter {
  return new CcxtAdapter({ exchangeId, httpsProxy: undefined, spotApiUrl: undefined })
}

// Kraken Futures lists no spot markets: its catalogue is linear USD
// perpetuals plus dated futures and inverse perpetuals the adapter
// deliberately does not serve.
function krakenFuturesMarkets(): Record<string, Record<string, unknown>> {
  return {
    'BTC/USD:USD': {
      symbol: 'BTC/USD:USD',
      type: 'swap',
      base: 'BTC',
      quote: 'USD',
      settle: 'USD',
      linear: true,
      active: true,
    },
    'BTC/USD:USD-260327': {
      symbol: 'BTC/USD:USD-260327',
      type: 'future',
      base: 'BTC',
      quote: 'USD',
      settle: 'USD',
      linear: true,
      active: true,
    },
    'BTC/USD:BTC': {
      symbol: 'BTC/USD:BTC',
      type: 'swap',
      base: 'BTC',
      quote: 'USD',
      settle: 'BTC',
      linear: false,
      active: true,
    },
  }
}

describe('CcxtAdapter against the MarketDataAdapter contract', () => {
  it('searches spot and linear perpetual markets with the exchange as source', async () => {
    const result = await adapter('bitget').searchSymbols('BTC', 10)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual([
        { symbolId: 'BTC/USDT', source: 'bitget', label: 'BTC / USDT · Spot' },
        { symbolId: 'BTC/USDT:USDT', source: 'bitget', label: 'BTC / USDT · Perpetual' },
      ])
    }
  })

  it('matches a separator-free query against unified symbols', async () => {
    const result = await adapter('bitget').searchSymbols('btcusdt', 10)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((hit) => hit.symbolId)).toEqual(['BTC/USDT', 'BTC/USDT:USDT'])
    }
  })

  it("caps search hits at the caller's limit", async () => {
    const result = await adapter('bitget').searchSymbols('', 1)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toHaveLength(1)
    }
  })

  it('pages forward with `since` when an exchange caps bars per call', async () => {
    stub.behaviors.set('bitget', {
      pageCap: 3,
      hasFunding: true,
      hasWatch: true,
      markets: defaultMarkets(),
    })

    const result = await adapter('bitget').fetchCandles('BTC/USDT', '1h', 10)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toHaveLength(10)
      expect(result.value[0]?.source).toBe('bitget')
      const times = result.value.map((candle) => candle.timeMs)
      const ascending = [...times].sort((a, b) => a - b)
      expect(times).toEqual(ascending)
    }
    stub.behaviors.delete('bitget')
  })

  it('rejects a timeframe the contract does not serve', async () => {
    const result = await adapter('bitget').fetchCandles('BTC/USDT', '7m', 10)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('7m')
    }
  })

  it('rejects a symbol the exchange does not list', async () => {
    const result = await adapter('bitget').fetchCandles('XRP/USDT', '1h', 10)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('XRP/USDT')
    }
  })

  it('returns funding points for a perpetual market', async () => {
    const until = Date.now()
    const result = await adapter('bitget').fetchFundingHistory(
      'BTC/USDT:USDT',
      until - 86_400_000,
      until,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.length).toBeGreaterThan(0)
      expect(result.value.every((point) => point.rate === 0.0001)).toBe(true)
    }
  })

  it('declares funding unsupported for a spot market instead of returning zeroes', async () => {
    const result = await adapter('bitget').fetchFundingHistory('BTC/USDT', 0, Date.now())

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('not supplied')
    }
  })

  it('declares funding unsupported when the exchange has no funding feed', async () => {
    stub.behaviors.set('gate', {
      pageCap: 1_000,
      hasFunding: false,
      hasWatch: true,
      markets: defaultMarkets(),
    })

    const result = await adapter('gate').fetchFundingHistory('BTC/USDT:USDT', 0, Date.now())

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('not supplied')
    }
    stub.behaviors.delete('gate')
  })
})

describe('CcxtAdapter for Kraken Futures', () => {
  it('searches only the linear perpetuals of the futures-only catalogue', async () => {
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      markets: krakenFuturesMarkets(),
    })

    const result = await adapter('krakenfutures').searchSymbols('BTC', 10)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual([
        { symbolId: 'BTC/USD:USD', source: 'krakenfutures', label: 'BTC / USD · Perpetual' },
      ])
    }
    stub.behaviors.delete('krakenfutures')
  })

  it('serves perpetual candles under the krakenfutures source', async () => {
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      markets: krakenFuturesMarkets(),
    })

    const result = await adapter('krakenfutures').fetchCandles('BTC/USD:USD', '1h', 5)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toHaveLength(5)
      expect(result.value.every((candle) => candle.source === 'krakenfutures')).toBe(true)
    }
    stub.behaviors.delete('krakenfutures')
  })

  it('rejects dated futures instead of serving them as perpetuals', async () => {
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      markets: krakenFuturesMarkets(),
    })

    const result = await adapter('krakenfutures').fetchCandles('BTC/USD:USD-260327', '1h', 5)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('future')
    }
    stub.behaviors.delete('krakenfutures')
  })

  it('returns funding points for a Kraken Futures perpetual', async () => {
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      markets: krakenFuturesMarkets(),
    })

    const until = Date.now()
    const result = await adapter('krakenfutures').fetchFundingHistory(
      'BTC/USD:USD',
      until - 86_400_000,
      until,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.length).toBeGreaterThan(0)
    }
    stub.behaviors.delete('krakenfutures')
  })
})

describe('CcxtAdapter streaming candle updates', () => {
  const MINUTE = 60_000
  const DAY = 86_400_000

  function trade(
    id: string,
    timestamp: number,
    price: number,
    amount: number,
  ): Record<string, unknown> {
    return { id, timestamp, price, amount, side: 'buy' }
  }

  it('reports watch support for a native candle watch and for a trade watch only', async () => {
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      hasWatchTrades: true,
      markets: krakenFuturesMarkets(),
    })
    const krakenAdapter = adapter('krakenfutures')
    const krakenPro = await krakenAdapter.createProExchange()
    expect(krakenPro.ok).toBe(true)
    if (krakenPro.ok) {
      expect(krakenAdapter.supportsWatch(krakenPro.value)).toBe(true)
    }
    stub.behaviors.delete('krakenfutures')

    stub.behaviors.set('bitget', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      hasWatchTrades: false,
      markets: defaultMarkets(),
    })
    const bitgetAdapter = adapter('bitget')
    const bitgetPro = await bitgetAdapter.createProExchange()
    expect(bitgetPro.ok).toBe(true)
    if (bitgetPro.ok) {
      expect(bitgetAdapter.supportsWatch(bitgetPro.value)).toBe(false)
    }
    stub.behaviors.delete('bitget')
  })

  it('delegates to the venue watchOHLCV where the venue offers one', async () => {
    const rows = [[1_700_000_000_000, 100, 101, 99, 100.5, 12]]
    stub.behaviors.set('gate', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: true,
      watchRows: rows,
      markets: defaultMarkets(),
    })
    const gateAdapter = adapter('gate')
    const pro = await gateAdapter.createProExchange()
    expect(pro.ok).toBe(true)
    if (pro.ok) {
      const updates = await gateAdapter.watchCandleUpdates(pro.value, 'BTC/USDT', '1m')
      expect(updates).toEqual(rows)
    }
    stub.behaviors.delete('gate')
  })

  it('aggregates Kraken Futures trades into the forming bar', async () => {
    const barStart = Math.floor(Date.now() / MINUTE) * MINUTE
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      hasWatchTrades: true,
      markets: krakenFuturesMarkets(),
      ohlcvRows: [],
      tradeBatches: [
        [trade('t1', barStart + 5_000, 100, 2), trade('t2', barStart + 20_000, 104, 3)],
        [trade('t3', barStart + 40_000, 98, 1)],
      ],
    })
    const krakenAdapter = adapter('krakenfutures')
    const pro = await krakenAdapter.createProExchange()
    expect(pro.ok).toBe(true)
    if (pro.ok) {
      const first = await krakenAdapter.watchCandleUpdates(pro.value, 'BTC/USD:USD', '1m')
      expect(first).toEqual([[barStart, 100, 104, 100, 104, 5]])
      const second = await krakenAdapter.watchCandleUpdates(pro.value, 'BTC/USD:USD', '1m')
      expect(second).toEqual([[barStart, 100, 104, 98, 98, 6]])
    }
    stub.behaviors.delete('krakenfutures')
  })

  it('counts a replayed trade once after a reconnect', async () => {
    const barStart = Math.floor(Date.now() / MINUTE) * MINUTE
    const replayed = trade('t1', barStart + 5_000, 100, 2)
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      hasWatchTrades: true,
      markets: krakenFuturesMarkets(),
      ohlcvRows: [],
      tradeBatches: [[replayed], [replayed, trade('t2', barStart + 9_000, 102, 1)]],
    })
    const krakenAdapter = adapter('krakenfutures')
    const pro = await krakenAdapter.createProExchange()
    expect(pro.ok).toBe(true)
    if (pro.ok) {
      await krakenAdapter.watchCandleUpdates(pro.value, 'BTC/USD:USD', '1m')
      const updates = await krakenAdapter.watchCandleUpdates(pro.value, 'BTC/USD:USD', '1m')
      expect(updates).toEqual([[barStart, 100, 102, 100, 102, 3]])
    }
    stub.behaviors.delete('krakenfutures')
  })

  it('emits the completed bar before the new forming bar on rollover', async () => {
    const barStart = Math.floor(Date.now() / MINUTE) * MINUTE
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      hasWatchTrades: true,
      markets: krakenFuturesMarkets(),
      ohlcvRows: [],
      tradeBatches: [
        [trade('t1', barStart + 5_000, 100, 2)],
        [trade('t2', barStart + MINUTE + 2_000, 103, 4)],
      ],
    })
    const krakenAdapter = adapter('krakenfutures')
    const pro = await krakenAdapter.createProExchange()
    expect(pro.ok).toBe(true)
    if (pro.ok) {
      await krakenAdapter.watchCandleUpdates(pro.value, 'BTC/USD:USD', '1m')
      const updates = await krakenAdapter.watchCandleUpdates(pro.value, 'BTC/USD:USD', '1m')
      expect(updates).toEqual([
        [barStart, 100, 100, 100, 100, 2],
        [barStart + MINUTE, 103, 103, 103, 103, 4],
      ])
    }
    stub.behaviors.delete('krakenfutures')
  })

  it('seeds the forming bar from the venue REST candle and folds backlog prices without their volume', async () => {
    const dayStart = Math.floor(Date.now() / DAY) * DAY
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      hasWatchTrades: true,
      markets: krakenFuturesMarkets(),
      ohlcvRows: [[dayStart, 100, 110, 90, 105, 7]],
      tradeBatches: [
        [trade('old-bar', dayStart - 5_000, 500, 9), trade('backlog', dayStart + 1_000, 112, 3)],
      ],
    })
    const krakenAdapter = adapter('krakenfutures')
    const pro = await krakenAdapter.createProExchange()
    expect(pro.ok).toBe(true)
    if (pro.ok) {
      const updates = await krakenAdapter.watchCandleUpdates(pro.value, 'BTC/USD:USD', '1d')
      // The stale trade from the previous bar never touches the
      // seeded bar; the backlog trade widens its range and moves
      // its close, but its volume is already inside the seed
      // candle, so the volume stays the seed's 7.
      expect(updates).toEqual([[dayStart, 100, 112, 90, 112, 7]])
    }
    stub.behaviors.delete('krakenfutures')
  })

  it('adds volume again for trades that arrive after the seed snapshot', async () => {
    const dayStart = Math.floor(Date.now() / DAY) * DAY
    const fresh = trade('fresh', Date.now() + MINUTE, 108, 2)
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      hasWatchTrades: true,
      markets: krakenFuturesMarkets(),
      ohlcvRows: [[dayStart, 100, 110, 90, 105, 7]],
      tradeBatches: [[fresh]],
    })
    const krakenAdapter = adapter('krakenfutures')
    const pro = await krakenAdapter.createProExchange()
    expect(pro.ok).toBe(true)
    if (pro.ok) {
      const updates = await krakenAdapter.watchCandleUpdates(pro.value, 'BTC/USD:USD', '1d')
      expect(updates).toEqual([[dayStart, 100, 110, 90, 108, 9]])
    }
    stub.behaviors.delete('krakenfutures')
  })
})

describe('CcxtAdapter funding venue quirks', () => {
  const DAY = 86_400_000

  it('clamps the Gate walk start into the venue 180-day window instead of dying on its error', async () => {
    stub.fundingCalls.length = 0
    const until = Date.now()
    const since = until - 300 * DAY

    const result = await adapter('gate').fetchFundingHistory('BTC/USDT:USDT', since, until)

    expect(result.ok).toBe(true)
    const firstCall = stub.fundingCalls.find((call) => call.id === 'gate')
    expect(firstCall).toBeDefined()
    // The raw 300-day start would be rejected by the venue outright.
    expect(firstCall?.since).toBeGreaterThan(until - 180 * DAY)
    if (result.ok) {
      expect(result.value.every((point) => point.timeMs > until - 180 * DAY)).toBe(true)
    }
  })

  it('asks Kraken Futures for its whole retained series in one wide call', async () => {
    stub.behaviors.set('krakenfutures', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: false,
      markets: krakenFuturesMarkets(),
    })
    stub.fundingCalls.length = 0
    const until = Date.now()

    const result = await adapter('krakenfutures').fetchFundingHistory(
      'BTC/USD:USD',
      until - DAY,
      until,
    )

    expect(result.ok).toBe(true)
    const call = stub.fundingCalls.find((entry) => entry.id === 'krakenfutures')
    expect(call?.limit).toBe(10_000)
    stub.behaviors.delete('krakenfutures')
  })

  it('walks Bitget page numbers back to the requested start instead of serving only the newest page', async () => {
    stub.behaviors.set('bitget', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: true,
      markets: defaultMarkets(),
      pagedFundingFloorMs: Date.now() - 90 * DAY,
    })
    stub.fundingCalls.length = 0
    const until = Date.now()
    const since = until - 60 * DAY

    const result = await adapter('bitget').fetchFundingHistory('BTC/USDT:USDT', since, until)

    expect(result.ok).toBe(true)
    if (result.ok) {
      // ~60 days of 8h settlements, not the ~33 days of page one.
      expect(result.value.length).toBeGreaterThanOrEqual(170)
      const first = result.value[0] as { timeMs: number }
      expect(first.timeMs - since).toBeLessThan(28_800_000)
      const times = result.value.map((point) => point.timeMs)
      expect(times).toEqual([...times].sort((a, b) => a - b))
    }
    const pageNos = stub.fundingCalls
      .filter((call) => call.id === 'bitget')
      .map((call) => call.pageNo)
    expect(pageNos).toEqual([1, 2])
    stub.behaviors.delete('bitget')
  })

  it('errors rather than truncating when the Bitget page budget cannot reach the requested start', async () => {
    stub.behaviors.set('bitget', {
      pageCap: 1_000,
      hasFunding: true,
      hasWatch: true,
      markets: defaultMarkets(),
      pagedFundingFloorMs: Date.now() - 500 * DAY,
    })
    const until = Date.now()

    const result = await adapter('bitget').fetchFundingHistory(
      'BTC/USDT:USDT',
      until - 600 * DAY,
      until,
    )

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain('truncated')
    }
    stub.behaviors.delete('bitget')
  })
})

describe('ccxtSymbolHits', () => {
  it('keeps only USD/USDT-quoted spot and linear perpetual markets', () => {
    const hits = ccxtSymbolHits(defaultMarkets(), 'kraken')

    expect(hits.map((hit) => hit.symbolId)).toEqual(['BTC/USDT', 'BTC/USDT:USDT', 'ETH/USD'])
    expect(hits.every((hit) => hit.source === 'kraken')).toBe(true)
  })
})

// Job 13 (2027-01-02): the pinned Binance adapter is confined to
// the spot host, so its catalogue held no perpetual market and a
// Binance futures chart died with a 502 even though the symbol is
// searchable. Perpetual requests must route through the adapter's
// unconfined side instance — the route Binance funding takes.
describe('spot-confined Binance candle routing (job 13)', () => {
  function binanceAdapter(): CcxtAdapter {
    return new CcxtAdapter({
      exchangeId: 'binance',
      httpsProxy: undefined,
      spotApiUrl: 'https://spot.example/api/v3',
    })
  }

  it('serves perpetual candles through the unconfined side instance', async () => {
    const result = await binanceAdapter().fetchCandles('BTC/USDT:USDT', '1h', 24)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.length).toBeGreaterThan(0)
      expect(result.value[0]?.symbolId).toBe('BTC/USDT:USDT')
      expect(result.value[0]?.source).toBe('binance')
    }
  })

  it('serves perpetual history backfill through the same route', async () => {
    const result = await binanceAdapter().fetchCandlesBefore('BTC/USDT:USDT', '1h', Date.now(), 24)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.length).toBeGreaterThan(0)
    }
  })

  it('still serves spot candles through the confined instance', async () => {
    const result = await binanceAdapter().fetchCandles('BTC/USDT', '1h', 24)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.length).toBeGreaterThan(0)
    }
  })

  it('still refuses a symbol neither catalogue carries', async () => {
    const result = await binanceAdapter().fetchCandles('NOPE/USDT:USDT', '1h', 24)
    expect(result.ok).toBe(false)
  })
})
