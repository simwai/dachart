// Wire parity battery for the route layer: a stateful sequence over
// real HTTP (register, login, refresh, layouts CRUD, share snapshot,
// logout, malformed and oversized bodies) whose expectations were
// pinned against the pre-decorator server. The decorator refactor must
// leave every status, problem title and cookie behaviour below
// unchanged; this file is the control that proves it.

import type { Server } from 'node:http'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createApiServer } from '../apps/server/src/api/http-server.js'
import { AuthService } from '../apps/server/src/auth/auth-service.js'
import { PasswordResetService } from '../apps/server/src/auth/password-reset-service.js'
import { BybitAdapter } from '../apps/server/src/data/bybit-adapter.js'
import { CandleStore } from '../apps/server/src/data/candle-store.js'
import { FundingStore } from '../apps/server/src/data/funding-store.js'
import { LiveStream } from '../apps/server/src/data/live-stream.js'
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
import { LayoutService } from '../apps/server/src/workspace/layout-service.js'
import { RoadmapService } from '../apps/server/src/workspace/roadmap-service.js'
import { DataSourceRegistry } from '../apps/server/src/data/data-source-registry.js'
import { DataSourceConnectionService } from '../apps/server/src/workspace/data-source-connection-service.js'
import { ScriptAlertService } from '../apps/server/src/workspace/script-alert-service.js'
import { ScriptGrantService } from '../apps/server/src/workspace/script-grant-service.js'
import { ScriptService } from '../apps/server/src/workspace/script-service.js'
import { ShareService } from '../apps/server/src/workspace/share-service.js'
import { WatchlistService } from '../apps/server/src/workspace/watchlist-service.js'

const EMAIL = 'parity@example.com'
const PASSWORD = 'parity-password-1'
const STATE = {
  panes: [
    { symbolId: 'BTCUSDT', source: 'bybit', timeframe: '1h', chartType: 'candles', studies: [] },
  ],
}
const SNAPSHOT = {
  panes: [
    { symbolId: 'BTCUSDT', source: 'bybit', timeframe: '1h', chartType: 'candles', studies: [] },
  ],
}

interface CallResult {
  readonly status: number
  readonly contentType: string
  readonly setCookie: string
  readonly body: unknown
  readonly text: string
}

let server: Server
let baseUrl = ''
let accessToken = ''
let refreshCookie = ''
let layoutId = ''
let shareId = ''

async function call(
  method: string,
  path: string,
  options: {
    token?: string
    cookie?: string
    body?: unknown
    rawBody?: string
  } = {},
): Promise<CallResult> {
  const headers: Record<string, string> = {}
  if (options.token !== undefined) {
    headers.authorization = `Bearer ${options.token}`
  }
  if (options.cookie !== undefined) {
    headers.cookie = options.cookie
  }
  let body: string | undefined
  if (options.rawBody !== undefined) {
    body = options.rawBody
    headers['content-type'] = 'application/json'
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body)
    headers['content-type'] = 'application/json'
  }
  const response = await fetch(`${baseUrl}${path}`, { method, headers, body })
  const text = await response.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    parsed = undefined
  }
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    setCookie: response.headers.get('set-cookie') ?? '',
    body: parsed,
    text,
  }
}

function problemTitle(result: CallResult): string {
  return (result.body as { title: string }).title
}

function refreshCookieOf(result: CallResult): string {
  const pair = result.setCookie.split(';')[0] ?? ''
  expect(pair.startsWith('dachart_refresh=')).toBe(true)
  return pair
}

beforeAll(async () => {
  const db: Database = createDatabase(':memory:')
  await migrateDatabase(db)
  const bybit = new BybitAdapter({ hostname: 'api.bybit.com', httpsProxy: undefined })
  const yahoo = new YahooAdapter()
  const layoutService = new LayoutService(db)
  const scriptService = new ScriptService(db)
  const authService = new AuthService(db, 'test-secret')
  server = createApiServer({
    authService,
    candleStore: new CandleStore(db, bybit, yahoo),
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
      new CandleStore(db, bybit, yahoo),
    ),
    scriptService,
    symbolSearchService: new SymbolSearchService(bybit, yahoo),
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

describe('route wire parity battery', () => {
  it('01 health answers ok', async () => {
    const result = await call('GET', '/api/v1/health')
    expect(result.status).toBe(200)
    expect(result.body).toEqual({ status: 'ok' })
  })

  it('02 register creates the account and sets the refresh cookie', async () => {
    const result = await call('POST', '/api/v1/auth/register', {
      body: { email: EMAIL, password: PASSWORD },
    })
    expect(result.status).toBe(201)
    expect((result.body as { user: { email: string } }).user.email).toBe(EMAIL)
    refreshCookieOf(result)
  })

  it('03 duplicate register is a 409 problem', async () => {
    const result = await call('POST', '/api/v1/auth/register', {
      body: { email: EMAIL, password: PASSWORD },
    })
    expect(result.status).toBe(409)
    expect(result.contentType).toContain('application/problem+json')
    expect(problemTitle(result)).toBe('Email Already Registered')
  })

  it('04 register with a malformed email is a 400 problem', async () => {
    const result = await call('POST', '/api/v1/auth/register', {
      body: { email: 'not-an-email', password: PASSWORD },
    })
    expect(result.status).toBe(400)
    expect(problemTitle(result)).toBe('Invalid Email')
  })

  it('05 register with a non-object body is a 400 Invalid Body problem', async () => {
    const result = await call('POST', '/api/v1/auth/register', { rawBody: '42' })
    expect(result.status).toBe(400)
    expect(problemTitle(result)).toBe('Invalid Body')
  })

  it('06 register with malformed JSON is a 400 Invalid JSON problem', async () => {
    const result = await call('POST', '/api/v1/auth/register', { rawBody: '{nope' })
    expect(result.status).toBe(400)
    expect(problemTitle(result)).toBe('Invalid JSON')
  })

  it('07 login with a wrong password is a 401 problem', async () => {
    const result = await call('POST', '/api/v1/auth/login', {
      body: { email: EMAIL, password: 'wrong-password' },
    })
    expect(result.status).toBe(401)
    expect(problemTitle(result)).toBe('Invalid Credentials')
  })

  it('08 login succeeds and issues token plus refresh cookie', async () => {
    const result = await call('POST', '/api/v1/auth/login', {
      body: { email: EMAIL, password: PASSWORD },
    })
    expect(result.status).toBe(200)
    accessToken = (result.body as { accessToken: string }).accessToken
    expect(accessToken.length).toBeGreaterThan(0)
    refreshCookie = refreshCookieOf(result)
  })

  it('09 me answers the account for a valid token', async () => {
    const result = await call('GET', '/api/v1/auth/me', { token: accessToken })
    expect(result.status).toBe(200)
    expect((result.body as { email: string }).email).toBe(EMAIL)
  })

  it('10 me without a token is a 401 problem', async () => {
    const result = await call('GET', '/api/v1/auth/me')
    expect(result.status).toBe(401)
    expect(result.contentType).toContain('application/problem+json')
  })

  it('11 refresh rotates the session from the cookie', async () => {
    const result = await call('POST', '/api/v1/auth/refresh', { cookie: refreshCookie })
    expect(result.status).toBe(200)
    accessToken = (result.body as { accessToken: string }).accessToken
    refreshCookie = refreshCookieOf(result)
  })

  it('12 refresh without a cookie is a 401 Invalid Refresh Token problem', async () => {
    const result = await call('POST', '/api/v1/auth/refresh')
    expect(result.status).toBe(401)
    expect(problemTitle(result)).toBe('Invalid Refresh Token')
  })

  it('13 layouts list starts empty for the new account', async () => {
    const result = await call('GET', '/api/v1/layouts', { token: accessToken })
    expect(result.status).toBe(200)
    expect((result.body as { data: unknown[] }).data).toEqual([])
  })

  it('14 creating a layout without a token is a 401 problem', async () => {
    const result = await call('POST', '/api/v1/layouts', {
      body: { name: 'Parity', state: STATE },
    })
    expect(result.status).toBe(401)
  })

  it('15 creating a layout succeeds', async () => {
    const result = await call('POST', '/api/v1/layouts', {
      token: accessToken,
      body: { name: 'Parity', state: STATE },
    })
    expect(result.status).toBe(201)
    layoutId = (result.body as { id: string }).id
    expect(layoutId.length).toBeGreaterThan(0)
  })

  it('16 creating a layout with an invalid state is a 400 problem', async () => {
    const result = await call('POST', '/api/v1/layouts', {
      token: accessToken,
      body: { name: 'Broken', state: { panes: [] } },
    })
    expect(result.status).toBe(400)
    expect(problemTitle(result)).toBe('Invalid Layout State')
  })

  it('17 creating a layout with a non-string name is a 400 Invalid Body problem', async () => {
    const result = await call('POST', '/api/v1/layouts', {
      token: accessToken,
      body: { name: 42, state: STATE },
    })
    expect(result.status).toBe(400)
    expect(problemTitle(result)).toBe('Invalid Body')
  })

  it('18 the layouts list now holds the created layout', async () => {
    const result = await call('GET', '/api/v1/layouts', { token: accessToken })
    expect(result.status).toBe(200)
    const data = (result.body as { data: Array<{ id: string }> }).data
    expect(data.map((entry) => entry.id)).toEqual([layoutId])
  })

  it('19 updating the layout succeeds', async () => {
    const result = await call('PUT', `/api/v1/layouts/${layoutId}`, {
      token: accessToken,
      body: { name: 'Parity Renamed', state: STATE },
    })
    expect(result.status).toBe(200)
    expect((result.body as { name: string }).name).toBe('Parity Renamed')
  })

  it('20 a non-numeric layout id answers 404 before auth (id check precedes the guard)', async () => {
    const result = await call('PUT', '/api/v1/layouts/abc', {
      body: { name: 'Nope', state: STATE },
    })
    expect(result.status).toBe(404)
    expect(problemTitle(result)).toBe('Not Found')
  })

  it('21 an unknown numeric layout id answers 404 from the service', async () => {
    const result = await call('PUT', '/api/v1/layouts/99999', {
      token: accessToken,
      body: { name: 'Nope', state: STATE },
    })
    expect(result.status).toBe(404)
  })

  it('22 publishing the share snapshot succeeds', async () => {
    const result = await call('PUT', `/api/v1/layouts/${layoutId}/share-snapshot`, {
      token: accessToken,
      body: SNAPSHOT,
    })
    expect(result.status).toBe(200)
    expect(typeof (result.body as { publishedAt: string }).publishedAt).toBe('string')
  })

  it('23 an invalid share snapshot body is a 400 problem', async () => {
    const result = await call('PUT', `/api/v1/layouts/${layoutId}/share-snapshot`, {
      token: accessToken,
      body: { panes: [] },
    })
    expect(result.status).toBe(400)
    expect(problemTitle(result)).toBe('Invalid Snapshot')
  })

  it('24 creating a share link succeeds', async () => {
    const result = await call('POST', `/api/v1/layouts/${layoutId}/shares`, {
      token: accessToken,
    })
    expect(result.status).toBe(201)
    shareId = (result.body as { id: string }).id
    expect(shareId.length).toBeGreaterThan(0)
  })

  it('25 the share list holds the created link', async () => {
    const result = await call('GET', `/api/v1/layouts/${layoutId}/shares`, {
      token: accessToken,
    })
    expect(result.status).toBe(200)
    const data = (result.body as { data: Array<{ id: string }> }).data
    expect(data.map((entry) => entry.id)).toEqual([shareId])
  })

  it('26 deleting the share link succeeds', async () => {
    const result = await call('DELETE', `/api/v1/layouts/${layoutId}/shares/${shareId}`, {
      token: accessToken,
    })
    expect(result.status).toBe(200)
  })

  it('27 an oversized layout body is a 413 problem', async () => {
    const oversized = JSON.stringify({ name: 'Big', state: STATE, pad: 'x'.repeat(4_400_000) })
    const result = await call('POST', '/api/v1/layouts', {
      token: accessToken,
      rawBody: oversized,
    })
    expect(result.status).toBe(413)
    expect(problemTitle(result)).toBe('Body Too Large')
  })

  it('28 logout clears the session cookie with a 204', async () => {
    const result = await call('POST', '/api/v1/auth/logout', { cookie: refreshCookie })
    expect(result.status).toBe(204)
    expect(result.setCookie).toContain('dachart_refresh=')
    expect(result.setCookie).toContain('Max-Age=0')
  })

  it('29 deleting the layout succeeds with a 204', async () => {
    const result = await call('DELETE', `/api/v1/layouts/${layoutId}`, { token: accessToken })
    expect(result.status).toBe(204)
  })

  it("30 an unknown route answers the registrar's 404 problem", async () => {
    const result = await call('GET', '/api/v1/nope')
    expect(result.status).toBe(404)
    expect(problemTitle(result)).toBe('Not Found')
    expect((result.body as { detail: string }).detail).toBe('No route for GET /api/v1/nope.')
  })
})
