import { err, ok, type Result } from "super-result"
import { beforeAll, describe, expect, it, vi } from "vitest"

import type { SymbolHit } from "../src/shared/api-types.js"
import type { Candle, CandleSource } from "../src/shared/candle.js"
import { createDatabase, migrateDatabase, type Database } from "../src/server/db/client.js"
import { CandleStore } from "../src/server/data/candle-store.js"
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

function fakeCandle(source: CandleSource, timeMs: number, close: number): Candle {
  return {
    timeMs,
    open: close,
    high: close + 1,
    low: close - 1,
    close,
    volume: 10,
    symbolId: source === "bybit" ? "BTCUSDT" : "AAPL",
    timeframe: source === "bybit" ? "1h" : "1d",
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
  it("SymbolSearchService merges both sources and passes the standing limits", async () => {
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
    const service = new SymbolSearchService(bybit, yahoo)

    const result = await service.search("a")

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((hit) => hit.symbolId)).toEqual(["BTCUSDT", "AAPL"])
    }
    expect(bybit.searchLimits).toEqual([20])
    expect(yahoo.searchLimits).toEqual([10])
  })

  it("SymbolSearchService errors only when both sources fail", async () => {
    const failing = new FakeAdapter("bybit", err(new Error("down")), err(new Error("down")))
    const alsoFailing = new FakeAdapter("yahoo", err(new Error("down")), err(new Error("down")))
    const service = new SymbolSearchService(failing, alsoFailing)

    const result = await service.search("a")

    expect(result.ok).toBe(false)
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
