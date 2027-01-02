import type { Server } from 'node:http'

import { err, ok, type Result } from 'super-result'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { type StockFundamentalsData } from '../packages/shared/src/stock-fundamentals-data.interface.js'
import { type StockFundamentalsResponse } from '../packages/shared/src/stock-fundamentals-response.interface.js'
import { createApiServer } from '../apps/server/src/api/http-server.js'
import { AuthService } from '../apps/server/src/auth/auth-service.js'
import { PasswordResetService } from '../apps/server/src/auth/password-reset-service.js'
import { createDatabase, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { BybitAdapter } from '../apps/server/src/data/bybit-adapter.js'
import { CandleStore } from '../apps/server/src/data/candle-store.js'
import { FundingStore } from '../apps/server/src/data/funding-store.js'
import { LiveStream } from '../apps/server/src/data/live-stream.js'
import type { MarketDataAdapter } from '../apps/server/src/data/market-data-adapter.interface.js'
import { ScriptAlertRunner } from '../apps/server/src/data/script-alert-runner.js'
import { StockFundamentalsService } from '../apps/server/src/data/stock-fundamentals-service.js'
import { type StockFundamentalsSource } from '../apps/server/src/data/stock-fundamentals-source.interface.js'
import { StockOwnershipService } from '../apps/server/src/data/stock-ownership-service.js'
import { StockScoreService } from '../apps/server/src/data/stock-score-service.js'
import { SymbolSearchService } from '../apps/server/src/data/symbol-search-service.js'
import { YahooAdapter } from '../apps/server/src/data/yahoo-adapter.js'
import { LogMailer } from '../apps/server/src/mail/log-mailer.js'
import { ApiTokenService } from '../apps/server/src/mcp/api-token-service.js'
import { LayoutManagementService } from '../apps/server/src/mcp/layout-management-service.js'
import { PendingViewService } from '../apps/server/src/mcp/pending-view-service.js'
import { ResultService } from '../apps/server/src/mcp/result-service.js'
import { SeriesPlotService } from '../apps/server/src/mcp/series-plot-service.js'
import { AlertService } from '../apps/server/src/workspace/alert-service.js'
import { DrawingService } from '../apps/server/src/workspace/drawing-service.js'
import { FeedbackService } from '../apps/server/src/workspace/feedback-service.js'
import { LayoutService } from '../apps/server/src/workspace/layout-service.js'
import { RoadmapService } from '../apps/server/src/workspace/roadmap-service.js'
import { DataSourceRegistry } from '../apps/server/src/data/data-source-registry.js'
import { DataSourceConnectionService } from '../apps/server/src/workspace/data-source-connection-service.js'
import { ScriptAlertService } from '../apps/server/src/workspace/script-alert-service.js'
import { ScriptGrantService } from '../apps/server/src/workspace/script-grant-service.js'
import { ScriptService } from '../apps/server/src/workspace/script-service.js'
import { ShareService } from '../apps/server/src/workspace/share-service.js'
import { WatchlistService } from '../apps/server/src/workspace/watchlist-service.js'
import {
  buildFundamentalsRows,
  fundamentalsApplies,
  rangePosition,
} from '../apps/web/src/utils/stocks/fundamentals.js'

// The yahoo client is constructed at module load inside the adapter, so
// the stub has to replace the library module itself, before the import.
const yahooStub = vi.hoisted(() => ({
  quotePayload: {} as Record<string, unknown>,
  quoteCalls: 0,
}))

vi.mock('yahoo-finance2', () => ({
  default: class {
    async chart(): Promise<unknown> {
      return { quotes: [] }
    }

    async search(): Promise<unknown> {
      return { quotes: [] }
    }

    async quote(): Promise<unknown> {
      yahooStub.quoteCalls += 1
      return yahooStub.quotePayload
    }
  },
}))

const DAY_MS = 24 * 60 * 60 * 1000

function fullQuotePayload(): Record<string, unknown> {
  return {
    currency: 'USD',
    regularMarketPrice: 260.5,
    marketCap: 3_420_000_000_000,
    trailingPE: 31.24,
    epsTrailingTwelveMonths: 8.34,
    // Yahoo's plain yield is a percentage, its trailing annual yield
    // a fraction; both fixtures describe the same 0.44% yield.
    dividendYield: 0.44,
    trailingAnnualDividendYield: 0.0043,
    fiftyTwoWeekHigh: 288.62,
    fiftyTwoWeekLow: 169.21,
    earningsTimestamp: new Date(Date.now() + 40 * DAY_MS),
    earningsTimestampStart: new Date(Date.now() + 38 * DAY_MS),
  }
}

describe('YahooAdapter.fetchFundamentals', () => {
  it('maps a full quote payload onto every field', async () => {
    yahooStub.quotePayload = fullQuotePayload()
    const result = await new YahooAdapter().fetchFundamentals('AAPL')
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    const data = result.value
    expect(data.currency).toBe('USD')
    expect(data.price).toBe(260.5)
    expect(data.marketCap).toBe(3_420_000_000_000)
    expect(data.trailingPe).toBe(31.24)
    expect(data.epsTtm).toBe(8.34)
    // The plain yield wins over the trailing annual yield, normalised
    // from its percentage units to the contract's fraction.
    expect(data.dividendYield).toBe(0.0044)
    expect(data.fiftyTwoWeekHigh).toBe(288.62)
    expect(data.fiftyTwoWeekLow).toBe(169.21)
    // The estimate window's start is the named earnings date.
    const expected = new Date(Date.now() + 38 * DAY_MS).toISOString().slice(0, 10)
    expect(data.nextEarningsDate).toBe(expected)
  })

  it('keeps fields the source does not carry as null on a partial payload', async () => {
    yahooStub.quotePayload = { currency: 'EUR', marketCap: 12_000_000_000 }
    const result = await new YahooAdapter().fetchFundamentals('SAP.DE')
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.value).toEqual({
      currency: 'EUR',
      price: null,
      marketCap: 12_000_000_000,
      trailingPe: null,
      epsTtm: null,
      dividendYield: null,
      fiftyTwoWeekHigh: null,
      fiftyTwoWeekLow: null,
      nextEarningsDate: null,
    })
  })

  it('falls back to the trailing annual dividend yield when the plain yield is absent', async () => {
    yahooStub.quotePayload = { trailingAnnualDividendYield: 0.021 }
    const result = await new YahooAdapter().fetchFundamentals('KO')
    expect(result.ok && result.value.dividendYield).toBe(0.021)
  })

  it("normalises the plain yield's percentage units to a fraction", async () => {
    // AAPL's real quote carries dividendYield 0.31, meaning 0.31%.
    yahooStub.quotePayload = { dividendYield: 0.31 }
    const result = await new YahooAdapter().fetchFundamentals('AAPL')
    expect(result.ok && result.value.dividendYield).toBe(0.0031)
  })

  it('reads a passed earnings date as missing instead of presenting it as next', async () => {
    yahooStub.quotePayload = { earningsTimestamp: new Date(Date.now() - 5 * DAY_MS) }
    const result = await new YahooAdapter().fetchFundamentals('AAPL')
    expect(result.ok && result.value.nextEarningsDate).toBeNull()
  })

  it('treats unusable field values as missing, not as numbers', async () => {
    yahooStub.quotePayload = { marketCap: 'big', trailingPE: Number.NaN, currency: 7 }
    const result = await new YahooAdapter().fetchFundamentals('AAPL')
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.value.marketCap).toBeNull()
    expect(result.value.trailingPe).toBeNull()
    expect(result.value.currency).toBeNull()
  })
})

class CountingSource implements StockFundamentalsSource {
  calls = 0
  failNext = false

  async fetchFundamentals(): Promise<Result<StockFundamentalsData, Error>> {
    this.calls += 1
    if (this.failNext) {
      this.failNext = false
      return err(new Error('upstream down'))
    }
    return ok({
      currency: 'USD',
      price: 100,
      marketCap: 1_000_000,
      trailingPe: null,
      epsTtm: null,
      dividendYield: null,
      fiftyTwoWeekHigh: null,
      fiftyTwoWeekLow: null,
      nextEarningsDate: null,
    })
  }
}

describe('StockFundamentalsService', () => {
  it('stamps the response and serves the second call from cache', async () => {
    const source = new CountingSource()
    const service = new StockFundamentalsService(source, () => 1_700_000_000_000)
    const first = await service.fundamentals('AAPL')
    const second = await service.fundamentals('AAPL')
    expect(source.calls).toBe(1)
    expect(first.ok && first.value.symbolId).toBe('AAPL')
    expect(first.ok && first.value.source).toBe('yahoo')
    expect(first.ok && first.value.fetchedAt).toBe(new Date(1_700_000_000_000).toISOString())
    expect(second).toEqual(first)
  })

  it('refetches once the cached retrieval is older than the TTL', async () => {
    const source = new CountingSource()
    let now = 1_700_000_000_000
    const service = new StockFundamentalsService(source, () => now)
    await service.fundamentals('AAPL')
    now += 15 * 60 * 1000 + 1
    await service.fundamentals('AAPL')
    expect(source.calls).toBe(2)
  })

  it('does not cache a failure', async () => {
    const source = new CountingSource()
    source.failNext = true
    const service = new StockFundamentalsService(source, () => 1_700_000_000_000)
    const failed = await service.fundamentals('AAPL')
    const retried = await service.fundamentals('AAPL')
    expect(failed.ok).toBe(false)
    expect(retried.ok).toBe(true)
    expect(source.calls).toBe(2)
  })
})

class FakeAdapter implements MarketDataAdapter {
  readonly source: 'bybit' | 'yahoo'

  constructor(source: 'bybit' | 'yahoo') {
    this.source = source
  }

  async fetchCandles(): Promise<Result<readonly never[], Error>> {
    return ok([])
  }

  async searchSymbols(): Promise<Result<readonly never[], Error>> {
    return ok([])
  }
}

describe('GET /api/v1/fundamentals/stock', () => {
  let server: Server
  let baseUrl: string
  let db: Database

  beforeAll(async () => {
    db = createDatabase(':memory:')
    await migrateDatabase(db)
    const bybitFake = new FakeAdapter('bybit')
    const yahooFake = new FakeAdapter('yahoo')
    const candleStore = new CandleStore(db, bybitFake, yahooFake)
    const layoutService = new LayoutService(db)
    const scriptService = new ScriptService(db)
    const authService = new AuthService(db, 'test-secret')
    const bybit = new BybitAdapter({ hostname: 'api.bybit.com', httpsProxy: undefined })
    server = createApiServer({
      authService,
      candleStore,
      fundingStore: new FundingStore(db, {}),
      liveStream: new LiveStream(bybit),
      layoutService,
      drawingService: new DrawingService(db),
      watchlistService: new WatchlistService(db),
      alertService: new AlertService(db),
      scriptAlertService: new ScriptAlertService(
        db,
        scriptService,
        new ScriptAlertRunner(),
        candleStore,
      ),
      scriptService,
      symbolSearchService: new SymbolSearchService(bybitFake, yahooFake),
      stockFundamentalsService: new StockFundamentalsService(new YahooAdapter()),
      stockScoreService: new StockScoreService(new YahooAdapter()),
      stockOwnershipService: new StockOwnershipService(new YahooAdapter()),
      apiTokenService: new ApiTokenService(db),
      layoutManagementService: new LayoutManagementService(layoutService, scriptService),
      resultService: new ResultService(db),
      seriesPlotService: new SeriesPlotService(db),
      pendingViewService: new PendingViewService(db),
      shareService: new ShareService(db, layoutService),
      scriptGrantService: new ScriptGrantService(db),
      passwordResetService: new PasswordResetService(db, authService, new LogMailer()),
      feedbackService: new FeedbackService(db),
      roadmapService: new RoadmapService(db),
      dataSourceConnectionService: new DataSourceConnectionService(
        db,
        new DataSourceRegistry(),
        'test-secret',
      ),
      publicBaseUrl: undefined,
      jwtSecret: 'test-secret',
    })
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve)
    })
    const address = server.address()
    if (address === null || typeof address === 'string') {
      throw new Error('server did not bind a port')
    }
    baseUrl = `http://127.0.0.1:${address.port}`
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve()
      })
    })
  })

  it('answers a guest with the mapped fundamentals', async () => {
    yahooStub.quotePayload = fullQuotePayload()
    const response = await fetch(`${baseUrl}/api/v1/fundamentals/stock?symbolId=AAPL`)
    expect(response.status).toBe(200)
    const body = (await response.json()) as StockFundamentalsResponse
    expect(body.symbolId).toBe('AAPL')
    expect(body.source).toBe('yahoo')
    expect(body.marketCap).toBe(3_420_000_000_000)
    expect(body.trailingPe).toBe(31.24)
    expect(typeof body.fetchedAt).toBe('string')
  })

  it('rejects an invalid symbol id', async () => {
    const response = await fetch(`${baseUrl}/api/v1/fundamentals/stock?symbolId=`)
    expect(response.status).toBe(400)
  })
})

function responseFixture(data: Partial<StockFundamentalsData>): StockFundamentalsResponse {
  return {
    symbolId: 'AAPL',
    source: 'yahoo',
    fetchedAt: '2026-12-29T22:00:00.000Z',
    currency: 'USD',
    price: null,
    marketCap: null,
    trailingPe: null,
    epsTtm: null,
    dividendYield: null,
    fiftyTwoWeekHigh: null,
    fiftyTwoWeekLow: null,
    nextEarningsDate: null,
    ...data,
  }
}

describe('fundamentals view model', () => {
  it('applies only to Yahoo-served symbols', () => {
    expect(fundamentalsApplies('yahoo')).toBe(true)
    expect(fundamentalsApplies('bybit')).toBe(false)
    expect(fundamentalsApplies('binance')).toBe(false)
    expect(fundamentalsApplies(undefined)).toBe(false)
  })

  it('formats every row of a full response', () => {
    const rows = buildFundamentalsRows(
      responseFixture({
        price: 223.5,
        marketCap: 3_420_000_000_000,
        trailingPe: 31.24,
        epsTtm: 8.34,
        dividendYield: 0.0044,
        fiftyTwoWeekHigh: 288.62,
        fiftyTwoWeekLow: 169.21,
        nextEarningsDate: '2027-01-28',
      }),
    )
    const byKey = new Map(rows.map((row) => [row.key, row.value]))
    expect(byKey.get('marketCap')).toBe('3.42tn')
    expect(byKey.get('trailingPe')).toBe('31.24')
    expect(byKey.get('epsTtm')).toBe('8.34')
    expect(byKey.get('dividendYield')).toBe('0.44%')
    expect(byKey.get('range52Week')).toBe('169.21 – 288.62')
    expect(byKey.get('nextEarnings')).toBe('28 Jan 2027')
  })

  it('leaves rows the source did not fill undefined, so the panel dashes them', () => {
    const rows = buildFundamentalsRows(responseFixture({ marketCap: 12_000_000_000 }))
    const byKey = new Map(rows.map((row) => [row.key, row.value]))
    expect(byKey.get('marketCap')).toBe('12bn')
    expect(byKey.get('trailingPe')).toBeUndefined()
    expect(byKey.get('epsTtm')).toBeUndefined()
    expect(byKey.get('dividendYield')).toBeUndefined()
    expect(byKey.get('range52Week')).toBeUndefined()
    expect(byKey.get('nextEarnings')).toBeUndefined()
  })

  it('places the range marker by the latest price and hides it without one', () => {
    const mid = responseFixture({ price: 150, fiftyTwoWeekLow: 100, fiftyTwoWeekHigh: 200 })
    expect(rangePosition(mid)).toBe(0.5)
    const noPrice = responseFixture({ fiftyTwoWeekLow: 100, fiftyTwoWeekHigh: 200 })
    expect(rangePosition(noPrice)).toBeUndefined()
    const degenerate = responseFixture({ price: 100, fiftyTwoWeekLow: 100, fiftyTwoWeekHigh: 100 })
    expect(rangePosition(degenerate)).toBeUndefined()
  })
})
