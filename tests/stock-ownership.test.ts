import type { Server } from 'node:http'

import { err, ok, type Result } from 'super-result'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { type InsiderTransaction } from '../packages/shared/src/insider-transaction.interface.js'
import { type StockOwnershipData } from '../packages/shared/src/stock-ownership-data.interface.js'
import { type StockOwnershipResponse } from '../packages/shared/src/stock-ownership-response.interface.js'
import { summariseInsiderNet } from '../packages/shared/src/stock-ownership.js'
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
import { StockOwnershipService } from '../apps/server/src/data/stock-ownership-service.js'
import { type StockOwnershipSource } from '../apps/server/src/data/stock-ownership-source.interface.js'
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

// The yahoo client is constructed at module load inside the adapter, so
// the stub has to replace the library module itself, before the import.
const yahooStub = vi.hoisted(() => ({
  quoteSummaryPayload: {} as Record<string, unknown>,
  quotePayload: {} as Record<string, unknown>,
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
      return yahooStub.quotePayload
    }

    async quoteSummary(): Promise<unknown> {
      return yahooStub.quoteSummaryPayload
    }
  },
}))

function fullSummaryPayload(): Record<string, unknown> {
  return {
    insiderTransactions: {
      transactions: [
        {
          filerName: 'COOK TIMOTHY D',
          filerRelation: 'Chief Executive Officer',
          transactionText: 'Purchase at price 300.00 per share.',
          shares: 1000,
          value: 300_000,
          startDate: new Date('2026-12-20T00:00:00.000Z'),
          ownership: 'D',
        },
        {
          filerName: 'NEWSTEAD JENNIFER',
          filerRelation: 'General Counsel',
          transactionText: 'Sale at price 345.04 per share.',
          shares: 2480,
          value: 855_699,
          startDate: new Date('2026-12-22T00:00:00.000Z'),
          ownership: 'D',
        },
        {
          // The source leaves some rows undescribed; they must stay
          // unclassified rather than being guessed into a side.
          filerName: 'NEWSTEAD JENNIFER',
          filerRelation: 'Officer',
          transactionText: '',
          shares: 30_104,
          startDate: new Date('2026-12-15T00:00:00.000Z'),
          ownership: 'D',
        },
        {
          filerRelation: 'Officer',
          transactionText: 'Sale at price 100.00 per share.',
          shares: 5,
          startDate: new Date('2026-12-10T00:00:00.000Z'),
        },
        {
          filerName: 'DATELESS FILER',
          transactionText: 'Sale at price 100.00 per share.',
          shares: 5,
        },
      ],
    },
    institutionOwnership: {
      ownershipList: [
        {
          organization: 'Blackrock Inc.',
          reportDate: new Date('2026-09-30T00:00:00.000Z'),
          position: 1_157_077_341,
          pctHeld: 0.0796,
          pctChange: -0.0051,
        },
        {
          organization: 'Padded Name LLC   ',
          reportDate: new Date('2026-06-30T00:00:00.000Z'),
          position: 22,
          pctHeld: 0,
        },
      ],
    },
    majorHoldersBreakdown: {
      insidersPercentHeld: 0.0169,
      institutionsPercentHeld: 0.6653,
      institutionsFloatPercentHeld: 0.6768,
      institutionsCount: 7820,
    },
  }
}

describe('YahooAdapter.fetchOwnership', () => {
  it("maps a full payload, classifying only the rows the source's wording classifies", async () => {
    yahooStub.quoteSummaryPayload = fullSummaryPayload()
    yahooStub.quotePayload = { currency: 'USD' }
    const result = await new YahooAdapter().fetchOwnership('AAPL')
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    const data = result.value
    expect(data.currency).toBe('USD')
    // The two rows without a filer or a date are dropped; the rest
    // come back newest first regardless of payload order.
    expect(data.insiderTransactions.map((row) => row.date)).toEqual([
      '2026-12-22',
      '2026-12-20',
      '2026-12-15',
    ])
    expect(data.insiderTransactions.map((row) => row.kind)).toEqual(['sell', 'buy', 'other'])
    expect(data.insiderTransactions[0]).toMatchObject({
      filerName: 'NEWSTEAD JENNIFER',
      filerRelation: 'General Counsel',
      shares: 2480,
      value: 855_699,
    })
    expect(data.insiderTransactions[2]?.value).toBeNull()
    expect(data.institutionalHolders).toHaveLength(2)
    expect(data.institutionalHolders[0]).toEqual({
      organization: 'Blackrock Inc.',
      reportDate: '2026-09-30',
      shares: 1_157_077_341,
      pctHeld: 0.0796,
      pctChange: -0.0051,
    })
    expect(data.institutionalHolders[1]?.organization).toBe('Padded Name LLC')
    expect(data.institutionalHolders[1]?.pctChange).toBeNull()
    expect(data.institutionsPercentHeld).toBe(0.6653)
    expect(data.institutionsCount).toBe(7820)
  })

  it('reads a payload without the modules as no reported data, not as an error', async () => {
    yahooStub.quoteSummaryPayload = {}
    yahooStub.quotePayload = { currency: 'EUR' }
    const result = await new YahooAdapter().fetchOwnership('VOW.DE')
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.value.insiderTransactions).toEqual([])
    expect(result.value.institutionalHolders).toEqual([])
    expect(result.value.institutionsPercentHeld).toBeNull()
    expect(result.value.institutionsCount).toBeNull()
  })
})

function transactionFixture(partial: Partial<InsiderTransaction>): InsiderTransaction {
  return {
    filerName: 'FILER',
    filerRelation: null,
    date: '2026-12-01',
    kind: 'other',
    shares: null,
    value: null,
    transactionText: null,
    ...partial,
  }
}

describe('summariseInsiderNet', () => {
  const nowMs = Date.UTC(2026, 11, 30)

  it('balances classified buys against sales inside the window', () => {
    const net = summariseInsiderNet(
      [
        transactionFixture({ kind: 'buy', date: '2026-12-01', shares: 100 }),
        transactionFixture({ kind: 'sell', date: '2026-11-01', shares: 40 }),
        transactionFixture({ kind: 'other', date: '2026-12-05', shares: 999 }),
      ],
      nowMs,
    )
    expect(net).toEqual({ buyCount: 1, sellCount: 1, netShares: 60 })
  })

  it("includes the window's first day and excludes anything older", () => {
    const net = summariseInsiderNet(
      [
        transactionFixture({ kind: 'buy', date: '2026-06-30', shares: 10 }),
        transactionFixture({ kind: 'buy', date: '2026-06-29', shares: 500 }),
      ],
      nowMs,
    )
    expect(net).toEqual({ buyCount: 1, sellCount: 0, netShares: 10 })
  })

  it('counts a classified row without a share count without moving the balance', () => {
    const net = summariseInsiderNet(
      [transactionFixture({ kind: 'sell', date: '2026-12-01', shares: null })],
      nowMs,
    )
    expect(net).toEqual({ buyCount: 0, sellCount: 1, netShares: 0 })
  })

  it('returns null when the window holds no classified row', () => {
    expect(summariseInsiderNet([transactionFixture({ kind: 'other' })], nowMs)).toBeNull()
    expect(summariseInsiderNet([], nowMs)).toBeNull()
  })
})

class CountingOwnershipSource implements StockOwnershipSource {
  calls = 0
  failNext = false
  data: StockOwnershipData = {
    currency: 'USD',
    insiderTransactions: [],
    institutionalHolders: [],
    institutionsPercentHeld: null,
    institutionsCount: null,
  }

  async fetchOwnership(): Promise<Result<StockOwnershipData, Error>> {
    this.calls += 1
    if (this.failNext) {
      this.failNext = false
      return err(new Error('upstream down'))
    }
    return ok(this.data)
  }
}

describe('StockOwnershipService', () => {
  const nowMs = Date.UTC(2026, 11, 30, 12, 0, 0)

  it('lists the ten most recent transactions while the net counts the full returned set', async () => {
    const source = new CountingOwnershipSource()
    source.data = {
      ...source.data,
      insiderTransactions: Array.from({ length: 12 }, (_, index) =>
        transactionFixture({
          kind: 'buy',
          date: `2026-12-${String(28 - index).padStart(2, '0')}`,
          shares: 10,
        }),
      ),
    }
    const service = new StockOwnershipService(source, () => nowMs)
    const result = await service.ownership('AAPL')
    expect(result.ok).toBe(true)
    if (!result.ok) {
      return
    }
    expect(result.value.insiderTransactions).toHaveLength(10)
    expect(result.value.insiderNet).toEqual({ buyCount: 12, sellCount: 0, netShares: 120 })
  })

  it("stamps the holders' as-of from the newest filing date among the rows", async () => {
    const source = new CountingOwnershipSource()
    source.data = {
      ...source.data,
      institutionalHolders: [
        { organization: 'A', reportDate: '2026-06-30', shares: 1, pctHeld: 0.1, pctChange: null },
        { organization: 'B', reportDate: '2026-09-30', shares: 2, pctHeld: 0.2, pctChange: 0.01 },
      ],
    }
    const service = new StockOwnershipService(source, () => nowMs)
    const result = await service.ownership('AAPL')
    expect(result.ok && result.value.holdersReportDate).toBe('2026-09-30')
  })

  it('serves the second call from cache and does not cache a failure', async () => {
    const source = new CountingOwnershipSource()
    const service = new StockOwnershipService(source, () => nowMs)
    await service.ownership('AAPL')
    await service.ownership('AAPL')
    expect(source.calls).toBe(1)
    source.failNext = true
    const failed = await service.ownership('MSFT')
    const retried = await service.ownership('MSFT')
    expect(failed.ok).toBe(false)
    expect(retried.ok).toBe(true)
    expect(source.calls).toBe(3)
  })
})

describe('ownership view model', () => {
  it('signs the net share balance and leaves zero unsigned', async () => {
    const { formatNetShares } = await import('../apps/web/src/utils/stocks/stock-ownership.js')
    expect(formatNetShares(1480)).toBe('+1,480')
    expect(formatNetShares(-1480)).toBe('−1,480')
    expect(formatNetShares(0)).toBe('0')
  })

  it('formats stakes as percents and position changes as signed percents', async () => {
    const { formatPositionChange, formatStake } =
      await import('../apps/web/src/utils/stocks/stock-ownership.js')
    expect(formatStake(0.0796)).toBe('7.96%')
    expect(formatStake(null)).toBeUndefined()
    expect(formatPositionChange(0.1372)).toBe('+13.72%')
    expect(formatPositionChange(-0.0051)).toBe('-0.51%')
    expect(formatPositionChange(null)).toBeUndefined()
  })

  it('dashes the fields the source did not carry', async () => {
    const { formatFullShareCount, formatMoneyAmount, formatShareCount } =
      await import('../apps/web/src/utils/stocks/stock-ownership.js')
    expect(formatFullShareCount(null)).toBeUndefined()
    expect(formatMoneyAmount(null)).toBeUndefined()
    expect(formatShareCount(null)).toBeUndefined()
    expect(formatFullShareCount(2480)).toBe('2,480')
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

describe('GET /api/v1/fundamentals/stock-ownership', () => {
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

  it('answers a guest with the mapped ownership data', async () => {
    yahooStub.quoteSummaryPayload = fullSummaryPayload()
    yahooStub.quotePayload = { currency: 'USD' }
    const response = await fetch(`${baseUrl}/api/v1/fundamentals/stock-ownership?symbolId=AAPL`)
    expect(response.status).toBe(200)
    const body = (await response.json()) as StockOwnershipResponse
    expect(body.symbolId).toBe('AAPL')
    expect(body.insiderTransactions).toHaveLength(3)
    expect(body.insiderNet).toEqual({ buyCount: 1, sellCount: 1, netShares: -1480 })
    expect(body.institutionalHolders).toHaveLength(2)
    expect(body.holdersReportDate).toBe('2026-09-30')
  })

  it('rejects an invalid symbol id', async () => {
    const response = await fetch(`${baseUrl}/api/v1/fundamentals/stock-ownership?symbolId=`)
    expect(response.status).toBe(400)
  })
})
