import type { Server } from 'node:http'

import { createPinia, setActivePinia } from 'pinia'
import { ok, type Result } from 'super-result'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { type SymbolHit } from '../packages/shared/src/symbol-hit.interface.js'
import { timeframeMs } from '../packages/shared/src/candle-helpers.js'
import { type Candle } from '../packages/shared/src/candle.interface.js'
import { type CandleSource } from '../packages/shared/src/candle-schemas.js'
import type { PaneState } from '../packages/shared/src/layout.js'
import { createApiServer } from '../apps/server/src/api/http-server.js'
import { AuthService } from '../apps/server/src/auth/auth-service.js'
import { PasswordResetService } from '../apps/server/src/auth/password-reset-service.js'
import { BybitAdapter } from '../apps/server/src/data/bybit-adapter.js'
import { CandleStore } from '../apps/server/src/data/candle-store.js'
import { FundingStore } from '../apps/server/src/data/funding-store.js'
import { LiveStream } from '../apps/server/src/data/live-stream.js'
import type { MarketDataAdapter } from '../apps/server/src/data/market-data-adapter.interface.js'
import { ScriptAlertRunner } from '../apps/server/src/data/script-alert-runner.js'
import { StockFundamentalsService } from '../apps/server/src/data/stock-fundamentals-service.js'
import { StockOwnershipService } from '../apps/server/src/data/stock-ownership-service.js'
import { StockScoreService } from '../apps/server/src/data/stock-score-service.js'
import { SymbolSearchService } from '../apps/server/src/data/symbol-search-service.js'
import { YahooAdapter } from '../apps/server/src/data/yahoo-adapter.js'
import { createDatabase, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { LogMailer } from '../apps/server/src/mail/log-mailer.js'
import { ApiTokenService } from '../apps/server/src/mcp/api-token-service.js'
import { LayoutManagementService } from '../apps/server/src/mcp/layout-management-service.js'
import { PendingViewService } from '../apps/server/src/mcp/pending-view-service.js'
import { ResultService } from '../apps/server/src/mcp/result-service.js'
import { SeriesPlotService } from '../apps/server/src/mcp/series-plot-service.js'
import { AlertService } from '../apps/server/src/workspace/alert-service.js'
import { DrawingService } from '../apps/server/src/workspace/drawing-service.js'
import { FeedbackService } from '../apps/server/src/workspace/feedback-service.js'
import { RoadmapService } from '../apps/server/src/workspace/roadmap-service.js'
import { DataSourceRegistry } from '../apps/server/src/data/data-source-registry.js'
import { DataSourceConnectionService } from '../apps/server/src/workspace/data-source-connection-service.js'
import { LayoutService } from '../apps/server/src/workspace/layout-service.js'
import { ScriptAlertService } from '../apps/server/src/workspace/script-alert-service.js'
import { ScriptService } from '../apps/server/src/workspace/script-service.js'
import { ScriptGrantService } from '../apps/server/src/workspace/script-grant-service.js'
import { ShareService } from '../apps/server/src/workspace/share-service.js'
import { WatchlistService } from '../apps/server/src/workspace/watchlist-service.js'
import { mergeOlderPage, useMarketStore } from '../apps/web/src/stores/market-store.js'

const HOUR_MS = 3_600_000
const BASE_MS = Date.UTC(2020, 0, 1)
const BAR_COUNT = 2500

function fixtureBars(count: number): Candle[] {
  return Array.from({ length: count }, (_, index) => ({
    timeMs: BASE_MS + index * HOUR_MS,
    open: 100 + index,
    high: 101 + index,
    low: 99 + index,
    close: 100 + index,
    volume: 10,
    symbolId: 'BTCUSDT',
    timeframe: '1h',
    source: 'bybit' as const,
  }))
}

const BARS = fixtureBars(BAR_COUNT)

function barEnd(index: number): number {
  return BASE_MS + index * HOUR_MS + HOUR_MS
}

class FixtureAdapter implements MarketDataAdapter {
  readonly source: CandleSource
  beforeCalls = 0

  constructor(
    source: CandleSource,
    private readonly _bars: readonly Candle[],
  ) {
    this.source = source
  }

  searchSymbols(): Promise<Result<readonly SymbolHit[], Error>> {
    return Promise.resolve(ok([]))
  }

  fetchCandles(
    _symbolId: string,
    _timeframe: string,
    limit?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    return Promise.resolve(ok(this._bars.slice(-(limit ?? 500))))
  }

  fetchCandlesBefore(
    _symbolId: string,
    timeframe: string,
    endMs: number,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>> {
    this.beforeCalls += 1
    const step = timeframeMs(timeframe) ?? 0
    const eligible = this._bars.filter((bar) => bar.timeMs + step <= endMs)
    return Promise.resolve(ok(eligible.slice(-limit)))
  }
}

describe('mergeOlderPage', () => {
  it('prepends older bars and drops the repeated boundary bar', () => {
    const existing = BARS.slice(1500)
    const page = BARS.slice(500, 1501)
    const { merged, added } = mergeOlderPage(existing, page)
    expect(added).toBe(1000)
    expect(merged).toHaveLength(2000)
    expect(merged[0]?.timeMs).toBe(BASE_MS + 500 * HOUR_MS)
    expect(merged[merged.length - 1]?.timeMs).toBe(BASE_MS + 2499 * HOUR_MS)
    const times = merged.map((candle) => candle.timeMs)
    expect(new Set(times).size).toBe(times.length)
    expect([...times].sort((a, b) => a - b)).toEqual(times)
  })

  it('adds nothing when the page holds only the boundary bar', () => {
    const existing = BARS.slice(1500)
    const { merged, added } = mergeOlderPage(existing, BARS.slice(1500, 1501))
    expect(added).toBe(0)
    expect(merged).toBe(existing)
  })

  it('adds nothing for an empty page', () => {
    const existing = BARS.slice(1500)
    const { merged, added } = mergeOlderPage(existing, [])
    expect(added).toBe(0)
    expect(merged).toBe(existing)
  })
})

describe('market store backfill', () => {
  let fetchCalls = 0

  function pane(): PaneState {
    return { symbolId: 'BTCUSDT', source: 'bybit', timeframe: '1h', chartType: 'candles' }
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    fetchCalls = 0
    vi.stubGlobal('fetch', async (input: string): Promise<Response> => {
      fetchCalls += 1
      const url = new URL(input, 'http://localhost')
      const limit = Number(url.searchParams.get('limit') ?? '500')
      const endRaw = url.searchParams.get('end')
      const eligible =
        endRaw === null ? BARS : BARS.filter((bar) => bar.timeMs + HOUR_MS <= Number(endRaw))
      return new Response(
        JSON.stringify({
          symbolId: 'BTCUSDT',
          timeframe: '1h',
          candles: eligible.slice(-limit),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    })
  })

  it('pages back to the listing start and then stops fetching', async () => {
    const market = useMarketStore()
    await market.loadSeries(undefined, pane())
    expect(market.seriesFor(pane())).toHaveLength(1000)
    expect(market.seriesFor(pane())[0]?.timeMs).toBe(BASE_MS + 1500 * HOUR_MS)

    await market.loadOlderSeries(undefined, pane())
    // The page is anchored at the oldest loaded bar's end and repeats
    // that boundary bar, so a full page adds 999 new bars, not 1000.
    expect(market.seriesFor(pane())).toHaveLength(1999)
    expect(market.seriesFor(pane())[0]?.timeMs).toBe(BASE_MS + 501 * HOUR_MS)

    await market.loadOlderSeries(undefined, pane())
    expect(market.seriesFor(pane())).toHaveLength(2500)
    expect(market.seriesFor(pane())[0]?.timeMs).toBe(BASE_MS)

    const callsAtStart = fetchCalls
    await market.loadOlderSeries(undefined, pane())
    expect(fetchCalls).toBe(callsAtStart)
    expect(market.seriesFor(pane())).toHaveLength(2500)
  })

  it('does not stack a second page load while one is in flight', async () => {
    const market = useMarketStore()
    await market.loadSeries(undefined, pane())
    const first = market.loadOlderSeries(undefined, pane())
    const second = market.loadOlderSeries(undefined, pane())
    await Promise.all([first, second])
    expect(market.seriesFor(pane())).toHaveLength(1999)
  })
})

const DAY_MS = 86_400_000

function dailyBars(count: number, newestMs: number): Candle[] {
  return Array.from({ length: count }, (_, index) => ({
    timeMs: newestMs - (count - 1 - index) * DAY_MS,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 10,
    symbolId: 'AAPL',
    timeframe: '1d',
    source: 'yahoo' as const,
  }))
}

class MutableYahooAdapter extends FixtureAdapter {
  bars: readonly Candle[] = []
  fetchCount = 0

  constructor() {
    super('yahoo', [])
  }

  override fetchCandles(
    symbolId: string,
    timeframe: string,
    limit?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    this.fetchCount += 1
    const rows = this.bars.filter((bar) => bar.symbolId === symbolId && bar.timeframe === timeframe)
    return Promise.resolve(ok(limit === undefined ? rows : rows.slice(-limit)))
  }
}

describe('stock daily history depth', () => {
  it('deepens a fresh but shallow cache instead of trusting its newest bar', async () => {
    const db = createDatabase(':memory:')
    await migrateDatabase(db)
    const yahoo = new MutableYahooAdapter()
    const store = new CandleStore(db, new FixtureAdapter('bybit', []), yahoo)
    const todayMs = Math.floor(Date.now() / DAY_MS) * DAY_MS

    yahoo.bars = dailyBars(60, todayMs)
    const shallow = await store.stockDailyHistory('AAPL')
    expect(shallow.ok && shallow.value).toHaveLength(60)

    yahoo.bars = dailyBars(1250, todayMs)
    const deepened = await store.stockDailyHistory('AAPL')
    expect(deepened.ok && deepened.value).toHaveLength(1250)
    expect(yahoo.fetchCount).toBe(2)

    const cached = await store.stockDailyHistory('AAPL')
    expect(cached.ok && cached.value).toHaveLength(1250)
    expect(yahoo.fetchCount).toBe(2)
  })
})

describe('candles endpoint end parameter', () => {
  let db: Database
  let server: Server
  let baseUrl = ''
  let adapter: FixtureAdapter

  beforeAll(async () => {
    // The store tests above stub the global fetch; the endpoint tests
    // must talk to the real server over the real fetch.
    vi.unstubAllGlobals()
    db = createDatabase(':memory:')
    await migrateDatabase(db)
    adapter = new FixtureAdapter('bybit', BARS)
    const yahoo = new FixtureAdapter('yahoo', [])
    const candleStore = new CandleStore(db, adapter, yahoo)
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
      symbolSearchService: new SymbolSearchService(adapter, yahoo),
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
      stockFundamentalsService: new StockFundamentalsService(new YahooAdapter()),
      stockScoreService: new StockScoreService(new YahooAdapter()),
      stockOwnershipService: new StockOwnershipService(new YahooAdapter()),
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

  async function getCandles(query: string): Promise<{ status: number; candles: Candle[] }> {
    const response = await fetch(`${baseUrl}/api/v1/candles/crypto?${query}`)
    const body = (await response.json()) as { candles?: Candle[] }
    return { status: response.status, candles: body.candles ?? [] }
  }

  it('keeps returning the latest page without an end parameter', async () => {
    const { status, candles } = await getCandles('symbolId=BTCUSDT&timeframe=1h&limit=1000')
    expect(status).toBe(200)
    expect(candles).toHaveLength(1000)
    expect(candles[0]?.timeMs).toBe(BASE_MS + 1500 * HOUR_MS)
    expect(candles[candles.length - 1]?.timeMs).toBe(BASE_MS + 2499 * HOUR_MS)
  })

  it('returns the page immediately before an end in the middle of the series', async () => {
    const { status, candles } = await getCandles(
      `symbolId=BTCUSDT&timeframe=1h&limit=1000&end=${barEnd(2000)}`,
    )
    expect(status).toBe(200)
    expect(candles).toHaveLength(1000)
    expect(candles[0]?.timeMs).toBe(BASE_MS + 1001 * HOUR_MS)
    expect(candles[candles.length - 1]?.timeMs).toBe(BASE_MS + 2000 * HOUR_MS)
  })

  it('serves a repeated before-page from the cache without refetching', async () => {
    const calls = adapter.beforeCalls
    const { candles } = await getCandles(
      `symbolId=BTCUSDT&timeframe=1h&limit=1000&end=${barEnd(2000)}`,
    )
    expect(candles).toHaveLength(1000)
    expect(adapter.beforeCalls).toBe(calls)
  })

  it("returns just the first bar at the first bar's end", async () => {
    const { candles } = await getCandles(
      `symbolId=BTCUSDT&timeframe=1h&limit=1000&end=${barEnd(0)}`,
    )
    expect(candles).toHaveLength(1)
    expect(candles[0]?.timeMs).toBe(BASE_MS)
  })

  it('returns an empty page before the first bar', async () => {
    const { status, candles } = await getCandles(
      `symbolId=BTCUSDT&timeframe=1h&limit=1000&end=${BASE_MS}`,
    )
    expect(status).toBe(200)
    expect(candles).toHaveLength(0)
  })

  it('rejects a non-numeric end parameter', async () => {
    const response = await fetch(
      `${baseUrl}/api/v1/candles/crypto?symbolId=BTCUSDT&timeframe=1h&end=abc`,
    )
    expect(response.status).toBe(400)
  })
})

describe('market store series load states', () => {
  const pane = (): PaneState => ({
    symbolId: 'BTCUSDT',
    source: 'bybit',
    timeframe: '1h',
    chartType: 'candles',
  })
  const candle = {
    timeMs: 0,
    open: 1,
    high: 2,
    low: 0.5,
    close: 1.5,
    volume: 10,
    symbolId: 'BTCUSDT',
    timeframe: '1h',
    source: 'bybit',
  }
  const jsonResponse = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  const seriesBody = (
    candles: readonly unknown[],
  ): { symbolId: string; timeframe: string; candles: readonly unknown[] } => ({
    symbolId: 'BTCUSDT',
    timeframe: '1h',
    candles,
  })

  it('moves idle to loading to loaded and shares one fetch between concurrent callers', async () => {
    setActivePinia(createPinia())
    const market = useMarketStore()
    let calls = 0
    let release: (response: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        calls += 1
        return new Promise<Response>((resolve) => {
          release = resolve
        })
      }),
    )
    const target = pane()
    expect(market.loadStateFor(target)).toBe('idle')
    const first = market.loadSeries(undefined, target)
    const second = market.loadSeries(undefined, target)
    // While the fetch is unsettled the state must read as loading --
    // the chart used to render this exact moment as "No data".
    expect(market.loadStateFor(target)).toBe('loading')
    release(jsonResponse(seriesBody([candle])))
    await Promise.all([first, second])
    expect(calls).toBe(1)
    expect(market.loadStateFor(target)).toBe('loaded')
    expect(market.seriesFor(target)).toHaveLength(1)
  })

  it('marks a settled empty answer as empty, distinct from loading', async () => {
    setActivePinia(createPinia())
    const market = useMarketStore()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(seriesBody([]))),
    )
    const target = pane()
    await market.loadSeries(undefined, target)
    expect(market.loadStateFor(target)).toBe('empty')
    expect(market.seriesFor(target)).toHaveLength(0)
  })

  it('marks a failed fetch as failed and surfaces the error', async () => {
    setActivePinia(createPinia())
    const market = useMarketStore()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ title: 'upstream down', status: 500 }, 500)),
    )
    const target = pane()
    await market.loadSeries(undefined, target)
    expect(market.loadStateFor(target)).toBe('failed')
    expect(market.error).toContain('upstream down')
  })
})
