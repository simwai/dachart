import { readFileSync } from 'node:fs'
import type { Server } from 'node:http'

import { err, ok, type Result } from 'super-result'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { type StockScoreInputs } from '../packages/shared/src/stock-score-inputs.interface.js'
import { type StockScoreResponse } from '../packages/shared/src/stock-score-response.interface.js'
import { computeStockScore, MODEL_VALUE_ASSUMPTIONS } from '../packages/shared/src/stock-score.js'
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
import { StockScoreService } from '../apps/server/src/data/stock-score-service.js'
import { type StockScoreSource } from '../apps/server/src/data/stock-score-source.interface.js'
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
  formatCheckNumbers,
  formatScoreValue,
  snowflakeAxes,
  snowflakePolygonPoints,
} from '../apps/web/src/utils/stocks/stock-score.js'

// Captured live from Yahoo on 2026-12-30 through the app's own
// yahoo-finance2 client (public market data), pruned to the modules
// fetchScoreInputs requests. The SPEC's three probed symbols.
interface CapturedPayload {
  readonly quoteSummary: Record<string, unknown>
  readonly quote: Record<string, unknown>
}

function captured(name: string): CapturedPayload {
  const url = new URL(`./fixtures/stock-score/${name}.json`, import.meta.url)
  return JSON.parse(readFileSync(url, 'utf8')) as CapturedPayload
}

const FIXTURES: Readonly<Record<string, CapturedPayload>> = {
  AAPL: captured('aapl'),
  'VOW.DE': captured('vow-de'),
  'NESN.SW': captured('nesn-sw'),
}

// The yahoo client is constructed at module load inside the adapter, so
// the stub has to replace the library module itself, before the import.
const yahooStub = vi.hoisted(() => ({
  payloads: {} as Readonly<Record<string, CapturedPayload>>,
}))

vi.mock('yahoo-finance2', () => ({
  default: class {
    async chart(): Promise<unknown> {
      return { quotes: [] }
    }

    async search(): Promise<unknown> {
      return { quotes: [] }
    }

    async quote(symbol: string): Promise<unknown> {
      return yahooStub.payloads[symbol]?.quote ?? {}
    }

    async quoteSummary(symbol: string): Promise<unknown> {
      return yahooStub.payloads[symbol]?.quoteSummary ?? {}
    }
  },
}))

yahooStub.payloads = FIXTURES

async function inputsFor(symbol: string): Promise<StockScoreInputs> {
  const result = await new YahooAdapter().fetchScoreInputs(symbol)
  if (!result.ok) {
    throw new Error(`fetchScoreInputs failed for ${symbol}`)
  }
  return result.value
}

function dimensionOf(
  response: ReturnType<typeof computeStockScore>,
  key: string,
): { passed: number; run: number; state: string; note: string | null } {
  const dimension = response.score?.dimensions.find((entry) => entry.key === key)
  if (dimension === undefined) {
    throw new Error(`dimension ${key} missing`)
  }
  return dimension
}

function checkOf(
  response: ReturnType<typeof computeStockScore>,
  dimensionKey: string,
  checkKey: string,
): { passed: boolean; value: number | null } | undefined {
  return response.score?.dimensions
    .find((entry) => entry.key === dimensionKey)
    ?.checks.find((entry) => entry.key === checkKey)
}

describe('YahooAdapter.fetchScoreInputs', () => {
  it('maps the AAPL capture onto the score inputs, units fixed at the boundary', async () => {
    const inputs = await inputsFor('AAPL')
    expect(inputs.currency).toBe('USD')
    expect(inputs.price).toBe(343.4)
    expect(inputs.trailingPe).toBeCloseTo(38.24, 2)
    expect(inputs.forwardPe).toBeCloseTo(32.48, 2)
    expect(inputs.epsTtm).toBe(8.98)
    expect(inputs.priceToSales).toBeCloseTo(10.42, 2)
    expect(inputs.pegRatio).toBe(3.88)
    expect(inputs.enterpriseToEbitda).toBe(29.321)
    // summaryDetail's yield is already a fraction and is taken as-is.
    expect(inputs.dividendYield).toBe(0.0031)
    expect(inputs.dividendRate).toBe(1.08)
    expect(inputs.payoutRatio).toBe(0.118)
    expect(inputs.sector).toBe('Technology')
    expect(inputs.hasFinancialData).toBe(true)
    expect(inputs.recommendationMean).toBeCloseTo(2.159, 3)
    expect(inputs.analystOpinions).toBe(38)
    // The recommendation trend's current month ("0m") is the one read.
    expect(inputs.strongBuyCount).toBe(6)
    expect(inputs.buyCount).toBe(20)
    expect(inputs.holdCount).toBe(12)
    expect(inputs.sellCount).toBe(3)
    expect(inputs.strongSellCount).toBe(3)
  })

  it("de-percents debtToEquity: Yahoo's 84.286 becomes the ratio 0.84", async () => {
    const inputs = await inputsFor('AAPL')
    expect(inputs.debtToEquity).toBeCloseTo(0.84286, 5)
  })

  it('reads a payload without financialData as an ETF-shaped answer', async () => {
    yahooStub.payloads = {
      ...FIXTURES,
      SPY: {
        quote: { currency: 'USD', regularMarketPrice: 600 },
        quoteSummary: { summaryDetail: { dividendYield: 0.013, dividendRate: 7.1 } },
      },
    }
    const inputs = await inputsFor('SPY')
    expect(inputs.hasFinancialData).toBe(false)
    expect(inputs.freeCashflow).toBeNull()
    expect(inputs.returnOnEquity).toBeNull()
    yahooStub.payloads = FIXTURES
  })

  it('keeps fields the source does not carry as null on a partial payload', async () => {
    yahooStub.payloads = { ...FIXTURES, PARTIAL: { quote: {}, quoteSummary: {} } }
    const inputs = await inputsFor('PARTIAL')
    expect(inputs.price).toBeNull()
    expect(inputs.trailingPe).toBeNull()
    expect(inputs.sector).toBeNull()
    expect(inputs.hasFinancialData).toBe(false)
    yahooStub.payloads = FIXTURES
  })
})

describe('computeStockScore on the captured symbols', () => {
  it('scores AAPL 21/30 with the growth, health and profitability dimensions full', async () => {
    const result = computeStockScore(await inputsFor('AAPL'))
    expect(result.score?.passed).toBe(21)
    expect(result.score?.run).toBe(30)
    expect(result.score?.index).toBe(70)
    expect(dimensionOf(result, 'valuation')).toMatchObject({ passed: 0, run: 6 })
    expect(dimensionOf(result, 'growth')).toMatchObject({ passed: 6, run: 6 })
    expect(dimensionOf(result, 'health')).toMatchObject({ passed: 6, run: 6 })
    expect(dimensionOf(result, 'profitability')).toMatchObject({ passed: 6, run: 6 })
    expect(dimensionOf(result, 'dividend')).toMatchObject({ passed: 3, run: 6 })
    // AAPL's buyback-inflated ROE (142% at a price/book of 44) is
    // printed and passed, but the dimension carries the footnote.
    expect(dimensionOf(result, 'profitability').note).toBe('roeDistorted')
  })

  it('lets the percent-unit debt/equity pass the health thresholds as a ratio', async () => {
    const result = computeStockScore(await inputsFor('AAPL'))
    expect(checkOf(result, 'health', 'debtToEquityLow')).toMatchObject({ passed: true })
    expect(checkOf(result, 'health', 'debtToEquityLow')?.value).toBeCloseTo(0.84286, 5)
  })

  it('scores VOW.DE 12/27: the missing earningsGrowth shrinks the growth denominator', async () => {
    const result = computeStockScore(await inputsFor('VOW.DE'))
    expect(result.score?.passed).toBe(12)
    expect(result.score?.run).toBe(27)
    expect(result.score?.index).toBe(44)
    // earningsGrowth is absent in the capture: its two checks and the
    // consistency check do not run, so growth is x/3, never x/6 with
    // three silent fails.
    expect(dimensionOf(result, 'growth')).toMatchObject({ passed: 1, run: 3 })
    expect(checkOf(result, 'growth', 'earningsGrowthPositive')).toBeUndefined()
    expect(checkOf(result, 'growth', 'growthConsistent')).toBeUndefined()
    expect(dimensionOf(result, 'valuation')).toMatchObject({ passed: 4, run: 6 })
    expect(dimensionOf(result, 'health')).toMatchObject({ passed: 4, run: 6 })
    expect(dimensionOf(result, 'profitability')).toMatchObject({ passed: 0, run: 6 })
  })

  it("prints VOW.DE's 246% payout as failed coverage checks, not as a verdict", async () => {
    const result = computeStockScore(await inputsFor('VOW.DE'))
    expect(checkOf(result, 'dividend', 'payoutSixty')).toMatchObject({
      passed: false,
      value: 2.4645,
    })
    expect(checkOf(result, 'dividend', 'payoutEightyFive')).toMatchObject({ passed: false })
    expect(checkOf(result, 'dividend', 'yieldThree')).toMatchObject({ passed: true })
    expect(dimensionOf(result, 'dividend')).toMatchObject({ passed: 3, run: 6 })
  })

  it('scores NESN.SW 11/29: the exploded PEG is no data, never a fail', async () => {
    const result = computeStockScore(await inputsFor('NESN.SW'))
    expect(result.score?.passed).toBe(11)
    expect(result.score?.run).toBe(29)
    expect(result.score?.index).toBe(38)
    // PEG 34.68 sits outside the sane band, so the check does not run
    // and valuation's denominator is 5.
    expect(checkOf(result, 'valuation', 'peg')).toBeUndefined()
    expect(dimensionOf(result, 'valuation')).toMatchObject({ passed: 2, run: 5 })
    expect(dimensionOf(result, 'health')).toMatchObject({ passed: 1, run: 6 })
    expect(dimensionOf(result, 'profitability')).toMatchObject({ passed: 4, run: 6 })
    expect(dimensionOf(result, 'dividend')).toMatchObject({ passed: 2, run: 6 })
  })

  it('shows the analyst consensus for all three captures, VOW.DE just above the gate', async () => {
    const aapl = computeStockScore(await inputsFor('AAPL'))
    expect(aapl.analyst).toMatchObject({ gated: false, opinions: 38, label: 'buy' })
    expect(aapl.analyst?.targetUpside).toBeCloseTo(0.0202, 3)
    const vow = computeStockScore(await inputsFor('VOW.DE'))
    expect(vow.analyst).toMatchObject({ gated: false, opinions: 6, label: 'buy' })
    const nesn = computeStockScore(await inputsFor('NESN.SW'))
    expect(nesn.analyst).toMatchObject({ gated: false, opinions: 22, label: 'buy' })
  })

  it('computes the model value from the printed assumptions, beside the score', async () => {
    const aapl = computeStockScore(await inputsFor('AAPL'))
    expect(aapl.modelValue?.negativeFcf).toBe(false)
    expect(aapl.modelValue?.fcfPerShare).toBeCloseTo(7.2706, 3)
    // Revenue growth 11.7% is capped at the config's 10%.
    expect(aapl.modelValue?.growthRate).toBe(MODEL_VALUE_ASSUMPTIONS.growthCap)
    expect(aapl.modelValue?.valuePerShare).toBeCloseTo(202.09, 1)
    expect(aapl.modelValue?.difference).toBeCloseTo(-0.4115, 3)
    const vow = computeStockScore(await inputsFor('VOW.DE'))
    // Revenue growth -6.3% is floored at the config's -5%.
    expect(vow.modelValue?.growthRate).toBe(MODEL_VALUE_ASSUMPTIONS.growthFloor)
    expect(vow.modelValue?.valuePerShare).toBeCloseTo(308.5, 0)
    const nesn = computeStockScore(await inputsFor('NESN.SW'))
    expect(nesn.modelValue?.valuePerShare).toBeCloseTo(18.48, 1)
    expect(nesn.modelValue?.difference).toBeCloseTo(-0.7867, 3)
  })
})

function syntheticInputs(overrides: Partial<StockScoreInputs>): StockScoreInputs {
  return {
    currency: 'USD',
    price: 100,
    trailingPe: null,
    forwardPe: null,
    epsTtm: null,
    epsForward: null,
    priceToBook: null,
    priceToSales: null,
    pegRatio: null,
    enterpriseToEbitda: null,
    sharesOutstanding: null,
    payoutRatio: null,
    dividendYield: null,
    dividendRate: null,
    totalCash: null,
    totalDebt: null,
    debtToEquity: null,
    currentRatio: null,
    quickRatio: null,
    returnOnEquity: null,
    returnOnAssets: null,
    revenueGrowth: null,
    earningsGrowth: null,
    operatingMargins: null,
    profitMargins: null,
    freeCashflow: null,
    totalRevenue: null,
    sector: null,
    hasFinancialData: true,
    recommendationMean: null,
    targetMeanPrice: null,
    targetHighPrice: null,
    targetLowPrice: null,
    analystOpinions: null,
    strongBuyCount: null,
    buyCount: null,
    holdCount: null,
    sellCount: null,
    strongSellCount: null,
    ...overrides,
  }
}

describe('computeStockScore edge cases', () => {
  it("treats a non-payer's dividend dimension as a fact, outside the aggregate", () => {
    const result = computeStockScore(
      syntheticInputs({ trailingPe: 10, dividendRate: 0, dividendYield: 0 }),
    )
    expect(dimensionOf(result, 'dividend').state).toBe('noDividend')
    // Only the trailing-P/E check ran anywhere, so the total is 1/1,
    // not 1/7 with a zeroed dividend dimension inside.
    expect(result.score?.passed).toBe(1)
    expect(result.score?.run).toBe(1)
  })

  it('returns no score at all without financial data', () => {
    const result = computeStockScore(
      syntheticInputs({ hasFinancialData: false, trailingPe: 10, dividendRate: 2 }),
    )
    expect(result.score).toBeNull()
  })

  it('gates the analyst line below five opinions', () => {
    const result = computeStockScore(
      syntheticInputs({ analystOpinions: 4, recommendationMean: 1.8 }),
    )
    expect(result.analyst?.gated).toBe(true)
    expect(result.analyst?.opinions).toBe(4)
  })

  it('reports a negative free cash flow as no model value, not a number', () => {
    const result = computeStockScore(
      syntheticInputs({ freeCashflow: -50, sharesOutstanding: 10, revenueGrowth: 0.05 }),
    )
    expect(result.modelValue?.negativeFcf).toBe(true)
    expect(result.modelValue?.valuePerShare).toBeNull()
  })

  it('flags the leverage caveat for financial-sector stocks', () => {
    const result = computeStockScore(
      syntheticInputs({ sector: 'Financial Services', debtToEquity: 8 }),
    )
    expect(dimensionOf(result, 'health').note).toBe('financialSector')
  })
})

class CountingSource implements StockScoreSource {
  calls = 0
  failNext = false

  async fetchScoreInputs(): Promise<Result<StockScoreInputs, Error>> {
    this.calls += 1
    if (this.failNext) {
      this.failNext = false
      return err(new Error('upstream down'))
    }
    return ok(syntheticInputs({ trailingPe: 10 }))
  }
}

describe('StockScoreService', () => {
  it('stamps the response and serves the second call from cache', async () => {
    const source = new CountingSource()
    const service = new StockScoreService(source, () => 1_700_000_000_000)
    const first = await service.score('AAPL')
    const second = await service.score('AAPL')
    expect(source.calls).toBe(1)
    expect(first.ok && first.value.symbolId).toBe('AAPL')
    expect(first.ok && first.value.source).toBe('yahoo')
    expect(first.ok && first.value.fetchedAt).toBe(new Date(1_700_000_000_000).toISOString())
    expect(first.ok && first.value.score?.passed).toBe(1)
    expect(second).toEqual(first)
  })

  it('refetches once the cached retrieval is older than the TTL', async () => {
    const source = new CountingSource()
    let now = 1_700_000_000_000
    const service = new StockScoreService(source, () => now)
    await service.score('AAPL')
    now += 15 * 60 * 1000 + 1
    await service.score('AAPL')
    expect(source.calls).toBe(2)
  })

  it('does not cache a failure', async () => {
    const source = new CountingSource()
    source.failNext = true
    const service = new StockScoreService(source, () => 1_700_000_000_000)
    const failed = await service.score('AAPL')
    const retried = await service.score('AAPL')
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

describe('GET /api/v1/fundamentals/stock-score', () => {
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

  it('answers a guest with the computed score for AAPL', async () => {
    const response = await fetch(`${baseUrl}/api/v1/fundamentals/stock-score?symbolId=AAPL`)
    expect(response.status).toBe(200)
    const body = (await response.json()) as StockScoreResponse
    expect(body.symbolId).toBe('AAPL')
    expect(body.source).toBe('yahoo')
    expect(body.score?.passed).toBe(21)
    expect(body.score?.run).toBe(30)
    expect(body.analyst?.gated).toBe(false)
    expect(body.modelValue?.valuePerShare).toBeCloseTo(202.09, 1)
    expect(typeof body.fetchedAt).toBe('string')
  })

  it('rejects an invalid symbol id', async () => {
    const response = await fetch(`${baseUrl}/api/v1/fundamentals/stock-score?symbolId=`)
    expect(response.status).toBe(400)
  })
})

describe('stock score view model', () => {
  it('formats every value kind the checks print', () => {
    expect(formatScoreValue(38.240536, 'multiple')).toBe('38.24')
    expect(formatScoreValue(0.84286, 'ratio')).toBe('0.84')
    expect(formatScoreValue(0.117, 'percentSigned')).toBe('+11.7%')
    expect(formatScoreValue(-0.063, 'percentSigned')).toBe('-6.3%')
    expect(formatScoreValue(0.118, 'percent')).toBe('11.8%')
    expect(formatScoreValue(105_658_376_192, 'amount')).toBe('105.66bn')
    expect(formatScoreValue(2.11, 'perShare')).toBe('2.11')
  })

  it("formats a check's value and reference as a pair", () => {
    const numbers = formatCheckNumbers({
      key: 'forwardEpsGrowth',
      passed: true,
      value: 10.57294,
      format: 'perShare',
      reference: 8.98,
      referenceFormat: 'perShare',
    })
    expect(numbers.value).toBe('10.57')
    expect(numbers.reference).toBe('8.98')
  })

  it("maps AAPL's dimension ratios onto the five snowflake axes", async () => {
    const result = computeStockScore(await inputsFor('AAPL'))
    if (result.score === null) {
      throw new Error('AAPL score missing')
    }
    const axesResult = snowflakeAxes(result.score.dimensions)
    if (!axesResult.ok) {
      throw new Error('AAPL axes missing')
    }
    const axes = axesResult.value
    expect(axes.map((axis) => axis.dimension.key)).toEqual([
      'valuation',
      'growth',
      'profitability',
      'health',
      'dividend',
    ])
    expect(axes.map((axis) => axis.point)).toEqual([
      { x: 120, y: 102 },
      { x: 173.3, y: 84.7 },
      { x: 152.9, y: 147.3 },
      { x: 87.1, y: 147.3 },
      { x: 93.4, y: 93.3 },
    ])
    expect(snowflakePolygonPoints(result.score.dimensions)).toBe(
      '120,102 173.3,84.7 152.9,147.3 87.1,147.3 93.4,93.3',
    )
  })

  it('leaves an unscored dividend axis without a snowflake value', () => {
    const result = computeStockScore(
      syntheticInputs({ trailingPe: 10, dividendRate: 0, dividendYield: 0 }),
    )
    if (result.score === null) {
      throw new Error('synthetic score missing')
    }
    const axesResult = snowflakeAxes(result.score.dimensions)
    if (!axesResult.ok) {
      throw new Error('synthetic axes missing')
    }
    const dividend = axesResult.value.find((axis) => axis.dimension.key === 'dividend')
    expect(dividend?.fill).toBeUndefined()
    expect(dividend?.point).toBeUndefined()
    expect(snowflakePolygonPoints(result.score.dimensions)).toBe('')
  })
})
