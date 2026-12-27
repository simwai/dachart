import { err, ok, type Result } from "super-result"
import { beforeAll, describe, expect, it, vi } from "vitest"

import type { SymbolHit } from "../src/shared/api-types.js"
import type { Candle, CandleSource } from "../src/shared/candle.js"
import { createDatabase, migrateDatabase, type Database } from "../src/server/db/client.js"
import { CandleStore } from "../src/server/data/candle-store.js"
import { FundingStore, type FundingDataSource } from "../src/server/data/funding-store.js"
import type { MarketDataAdapter } from "../src/server/data/market-data-adapter.js"
import { SymbolSearchService } from "../src/server/data/symbol-search-service.js"
import { YahooAdapter } from "../src/server/data/yahoo-adapter.js"

// The yahoo client is constructed at module load inside the adapter, so
// the stub has to replace the library module itself, before the import.
const yahooStub = vi.hoisted(() => ({
  chartPayload: { quotes: [] as unknown[] },
  searchPayload: { quotes: [] as unknown[] },
  chartCalls: 0,
  lastQuotesCount: 0,
}))

vi.mock("yahoo-finance2", () => ({
  default: class {
    async chart(): Promise<unknown> {
      yahooStub.chartCalls += 1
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
  readonly source: CandleSource = "bybit"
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
    symbolId: source === "bybit" ? "BTCUSDT" : source === "yahoo" ? "AAPL" : "BTC/USDT",
    timeframe: source === "yahoo" ? "1d" : "1h",
    source,
  }
}

describe("YahooAdapter against the MarketDataAdapter contract", () => {
  it("rejects a non-daily timeframe without calling Yahoo", async () => {
    const adapter = new YahooAdapter()
    yahooStub.chartCalls = 0

    const result = await adapter.fetchCandles("AAPL", "1h")

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain("1h")
      expect(result.error.message).toContain("daily")
    }
    expect(yahooStub.chartCalls).toBe(0)
  })

  it("returns parsed daily candles for the 1d timeframe", async () => {
    const adapter = new YahooAdapter()
    yahooStub.chartPayload = { quotes: [chartQuote(1, 100), chartQuote(2, 101)] }

    const result = await adapter.fetchCandles("AAPL", "1d")

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toHaveLength(2)
      expect(result.value[0]).toMatchObject({
        symbolId: "AAPL",
        timeframe: "1d",
        source: "yahoo",
        close: 100,
      })
      expect(result.value[1]?.close).toBe(101)
    }
  })

  it("keeps only the most recent candles when a limit is passed", async () => {
    const adapter = new YahooAdapter()
    yahooStub.chartPayload = {
      quotes: [chartQuote(1, 100), chartQuote(2, 101), chartQuote(3, 102)],
    }

    const result = await adapter.fetchCandles("AAPL", "1d", 2)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.close)).toEqual([101, 102])
    }
  })

  it("maps the search limit onto the Yahoo quotes cap", async () => {
    const adapter = new YahooAdapter()
    yahooStub.searchPayload = {
      quotes: [{ symbol: "AAPL", quoteType: "EQUITY", longname: "Apple Inc.", shortname: "Apple" }],
    }

    const result = await adapter.searchSymbols("apple", 7)

    expect(yahooStub.lastQuotesCount).toBe(7)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual([{ symbolId: "AAPL", source: "yahoo", label: "Apple Inc." }])
    }
  })
})

describe("consumers against a fake MarketDataAdapter", () => {
  it("SymbolSearchService merges all sources and passes the standing limits", async () => {
    const bybit = new FakeAdapter(
      "bybit",
      ok([]),
      ok([{ symbolId: "BTCUSDT", source: "bybit", label: "BTC / USDT · Perpetual" }]),
    )
    const yahoo = new FakeAdapter(
      "yahoo",
      ok([]),
      ok([{ symbolId: "AAPL", source: "yahoo", label: "Apple Inc." }]),
    )
    const binance = new FakeAdapter(
      "binance",
      ok([]),
      ok([{ symbolId: "BTC/USDT", source: "binance", label: "BTC / USDT · Spot" }]),
    )
    const service = new SymbolSearchService(bybit, yahoo, [binance])

    const result = await service.search("a")

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((hit) => hit.symbolId)).toEqual(["BTCUSDT", "BTC/USDT", "AAPL"])
    }
    expect(bybit.searchLimits).toEqual([8])
    expect(yahoo.searchLimits).toEqual([6])
    expect(binance.searchLimits).toEqual([3])
  })

  it("SymbolSearchService errors only when every source fails", async () => {
    const failing = new FakeAdapter("bybit", err(new Error("down")), err(new Error("down")))
    const alsoFailing = new FakeAdapter("yahoo", err(new Error("down")), err(new Error("down")))
    const service = new SymbolSearchService(failing, alsoFailing)

    const result = await service.search("a")

    expect(result.ok).toBe(false)
  })

  it("SymbolSearchService keeps the surviving sources' hits when one fails", async () => {
    const failing = new FakeAdapter("binance", err(new Error("down")), err(new Error("down")))
    const bybit = new FakeAdapter(
      "bybit",
      ok([]),
      ok([{ symbolId: "BTCUSDT", source: "bybit", label: "BTC / USDT · Perpetual" }]),
    )
    const yahoo = new FakeAdapter("yahoo", ok([]), ok([]))
    const service = new SymbolSearchService(bybit, yahoo, [failing])

    const result = await service.search("btc")

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((hit) => hit.symbolId)).toEqual(["BTCUSDT"])
    }
  })
})

describe("CandleStore against fake MarketDataAdapters", () => {
  let db: Database

  beforeAll(async () => {
    db = createDatabase(":memory:")
    await migrateDatabase(db)
  })

  it("serves crypto history through the bybit-shaped adapter and caches it", async () => {
    const now = Date.now()
    const bybit = new FakeAdapter(
      "bybit",
      ok([fakeCandle("bybit", now - 3_600_000, 100), fakeCandle("bybit", now, 101)]),
      ok([]),
    )
    const yahoo = new FakeAdapter("yahoo", ok([]), ok([]))
    const store = new CandleStore(db, bybit, yahoo)

    const result = await store.cryptoHistory("BTCUSDT", "1h", 2)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.close)).toEqual([100, 101])
      expect(result.value[0]?.source).toBe("bybit")
    }
  })

  it("refills a short cache whose newest bar is still fresh", async () => {
    const now = Date.now()
    const hour = 3_600_000
    const bybit = new CountingAdapter(
      ok([fakeCandle("bybit", now - hour, 100), fakeCandle("bybit", now, 101)]),
    )
    const yahoo = new FakeAdapter("yahoo", ok([]), ok([]))
    const store = new CandleStore(db, bybit, yahoo)

    const first = await store.cryptoHistory("ETHUSDT", "1h", 5)
    expect(first.ok).toBe(true)
    if (first.ok) {
      expect(first.value).toHaveLength(2)
    }
    expect(bybit.fetchCount).toBe(1)

    bybit.setCandles(
      ok([
        fakeCandle("bybit", now - 4 * hour, 97),
        fakeCandle("bybit", now - 3 * hour, 98),
        fakeCandle("bybit", now - 2 * hour, 99),
        fakeCandle("bybit", now - hour, 100),
        fakeCandle("bybit", now, 101),
      ]),
    )
    const second = await store.cryptoHistory("ETHUSDT", "1h", 5)

    expect(bybit.fetchCount).toBe(2)
    expect(second.ok).toBe(true)
    if (second.ok) {
      expect(second.value).toHaveLength(5)
    }
  })

  it("does not refetch a complete, fresh cache", async () => {
    const now = Date.now()
    const hour = 3_600_000
    const bars = [0, 1, 2, 3, 4].map((offset) =>
      fakeCandle("bybit", now - (4 - offset) * hour, 200 + offset),
    )
    const bybit = new CountingAdapter(ok(bars))
    const yahoo = new FakeAdapter("yahoo", ok([]), ok([]))
    const store = new CandleStore(db, bybit, yahoo)

    const first = await store.cryptoHistory("SOLUSDT", "1h", 5)
    const second = await store.cryptoHistory("SOLUSDT", "1h", 5)

    expect(bybit.fetchCount).toBe(1)
    expect(first.ok && second.ok).toBe(true)
    if (second.ok) {
      expect(second.value).toHaveLength(5)
    }
  })

  it("routes crypto history to the adapter of the requested source", async () => {
    const now = Date.now()
    const bybit = new FakeAdapter("bybit", ok([]), ok([]))
    const yahoo = new FakeAdapter("yahoo", ok([]), ok([]))
    const binance = new FakeAdapter(
      "binance",
      ok([fakeCandle("binance", now - 3_600_000, 90), fakeCandle("binance", now, 91)]),
      ok([]),
    )
    const store = new CandleStore(db, bybit, yahoo, [binance])

    const result = await store.cryptoHistory("BTC/USDT", "1h", 2, "binance")

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.close)).toEqual([90, 91])
      expect(result.value[0]?.source).toBe("binance")
    }
  })

  it("serves stock daily history through the yahoo-shaped adapter", async () => {
    const now = Date.now()
    const bybit = new FakeAdapter("bybit", ok([]), ok([]))
    const yahoo = new FakeAdapter(
      "yahoo",
      ok([fakeCandle("yahoo", now - 86_400_000, 50), fakeCandle("yahoo", now, 51)]),
      ok([]),
    )
    const store = new CandleStore(db, bybit, yahoo)

    const result = await store.stockDailyHistory("AAPL")

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((candle) => candle.close)).toEqual([50, 51])
      expect(result.value[0]?.source).toBe("yahoo")
    }
  })
})

describe("FundingStore against fake funding sources", () => {
  let db: Database

  beforeAll(async () => {
    db = createDatabase(":memory:")
    await migrateDatabase(db)
  })

  class FakeFundingSource implements FundingDataSource {
    fetchCount = 0

    async fetchFundingHistory(
      _symbolId: string,
      sinceMs: number,
    ): Promise<Result<readonly { timeMs: number; rate: number }[], Error>> {
      this.fetchCount += 1
      return ok([
        { timeMs: sinceMs, rate: 0.0001 },
        { timeMs: sinceMs + 28_800_000, rate: 0.0002 },
      ])
    }
  }

  it("serves and caches funding per source", async () => {
    const bitget = new FakeFundingSource()
    const store = new FundingStore(db, { bitget })
    const since = 1_700_000_000_000
    const until = since + 86_400_000

    const first = await store.history("BTC/USDT:USDT", since, until, "bitget")
    const second = await store.history("BTC/USDT:USDT", since, until, "bitget")

    expect(first.ok && second.ok).toBe(true)
    if (second.ok) {
      expect(second.value).toHaveLength(2)
      expect(second.value[1]?.rate).toBe(0.0002)
    }
    expect(bitget.fetchCount).toBe(1)
  })

  it("fails a source with no registered funding feed instead of returning zeroes", async () => {
    const store = new FundingStore(db, { bybit: new FakeFundingSource() })

    const result = await store.history("BTC/USDT", 0, 86_400_000, "kraken")

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.message).toContain("not supplied")
    }
  })
})
