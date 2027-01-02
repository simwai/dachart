// The MCP script-delete route is exercised over real HTTP because its
// contract is the wire behaviour: the API token authenticates, only the
// owner's scripts can be removed, and an unknown id answers with the
// same 404 problem the UI delete returns. Two users throughout, to
// prove per-user isolation.

import type { Server } from 'node:http'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createApiServer } from '../apps/server/src/api/http-server.js'
import { AuthService } from '../apps/server/src/auth/auth-service.js'
import { PasswordResetService } from '../apps/server/src/auth/password-reset-service.js'
import { LogMailer } from '../apps/server/src/mail/log-mailer.js'
import { BybitAdapter } from '../apps/server/src/data/bybit-adapter.js'
import { CandleStore } from '../apps/server/src/data/candle-store.js'
import { FundingStore } from '../apps/server/src/data/funding-store.js'
import { LiveStream } from '../apps/server/src/data/live-stream.js'
import { StockFundamentalsService } from '../apps/server/src/data/stock-fundamentals-service.js'
import { StockOwnershipService } from '../apps/server/src/data/stock-ownership-service.js'
import { StockScoreService } from '../apps/server/src/data/stock-score-service.js'
import { SymbolSearchService } from '../apps/server/src/data/symbol-search-service.js'
import { YahooAdapter } from '../apps/server/src/data/yahoo-adapter.js'
import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { ApiTokenService } from '../apps/server/src/mcp/api-token-service.js'
import { LayoutManagementService } from '../apps/server/src/mcp/layout-management-service.js'
import { PendingViewService } from '../apps/server/src/mcp/pending-view-service.js'
import { ResultService } from '../apps/server/src/mcp/result-service.js'
import { SeriesPlotService } from '../apps/server/src/mcp/series-plot-service.js'
import { ScriptAlertRunner } from '../apps/server/src/data/script-alert-runner.js'
import { AlertService } from '../apps/server/src/workspace/alert-service.js'
import { ScriptAlertService } from '../apps/server/src/workspace/script-alert-service.js'
import { DrawingService } from '../apps/server/src/workspace/drawing-service.js'
import { FeedbackService } from '../apps/server/src/workspace/feedback-service.js'
import { RoadmapService } from '../apps/server/src/workspace/roadmap-service.js'
import { DataSourceRegistry } from '../apps/server/src/data/data-source-registry.js'
import { DataSourceConnectionService } from '../apps/server/src/workspace/data-source-connection-service.js'
import { LayoutService } from '../apps/server/src/workspace/layout-service.js'
import { ScriptService } from '../apps/server/src/workspace/script-service.js'
import { ScriptGrantService } from '../apps/server/src/workspace/script-grant-service.js'
import { ShareService } from '../apps/server/src/workspace/share-service.js'
import { WatchlistService } from '../apps/server/src/workspace/watchlist-service.js'

const SOURCE = '//@version=5\nindicator("Delete Me")\nplot(close)\n'

let server: Server
let baseUrl = ''
let tokenA = ''
let tokenB = ''

beforeAll(async () => {
  const db: Database = createDatabase(':memory:')
  await migrateDatabase(db)
  const now = epochSecondsNow()
  const users = db.getRepository(UserEntity)
  const inserted = await users.save([
    users.create({ email: 'a@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
    users.create({ email: 'b@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
  ])
  const userA = inserted[0]?.id ?? 0
  const userB = inserted[1]?.id ?? 0

  const tokens = new ApiTokenService(db)
  const createdA = await tokens.create(userA, 'test-a')
  const createdB = await tokens.create(userB, 'test-b')
  if (!createdA.ok || !createdB.ok) {
    throw new Error('token setup failed')
  }
  tokenA = createdA.value.token
  tokenB = createdB.value.token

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
    apiTokenService: tokens,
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

async function saveScript(token: string): Promise<{ status: number; id: string }> {
  const response = await fetch(`${baseUrl}/api/v1/mcp/scripts`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Delete Me', source: SOURCE }),
  })
  const body: unknown = await response.json()
  const id = typeof body === 'object' && body !== null && 'id' in body ? String(body.id) : ''
  return { status: response.status, id }
}

async function deleteScript(
  token: string | undefined,
  scriptId: string,
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${baseUrl}/api/v1/mcp/scripts/${scriptId}`, {
    method: 'DELETE',
    ...(token === undefined ? {} : { headers: { authorization: `Bearer ${token}` } }),
  })
  const text = await response.text()
  return { status: response.status, body: text === '' ? undefined : (JSON.parse(text) as unknown) }
}

async function listScripts(token: string): Promise<readonly unknown[]> {
  const response = await fetch(`${baseUrl}/api/v1/scripts`, {
    headers: { authorization: `Bearer ${token}` },
  })
  const body: unknown = await response.json()
  if (typeof body === 'object' && body !== null && 'data' in body && Array.isArray(body.data)) {
    return body.data
  }
  return []
}

describe('DELETE /api/v1/mcp/scripts/:id', () => {
  it('deletes a script saved through the MCP route, for its owner only', async () => {
    const saved = await saveScript(tokenA)
    expect(saved.status).toBe(201)
    expect(saved.id).not.toBe('')

    const foreign = await deleteScript(tokenB, saved.id)
    expect(foreign.status).toBe(404)
    expect(await listScripts(tokenA)).toHaveLength(1)

    const anonymous = await deleteScript(undefined, saved.id)
    expect(anonymous.status).toBe(401)
    expect(await listScripts(tokenA)).toHaveLength(1)

    const removed = await deleteScript(tokenA, saved.id)
    expect(removed.status).toBe(204)
    expect(await listScripts(tokenA)).toHaveLength(0)

    const again = await deleteScript(tokenA, saved.id)
    expect(again.status).toBe(404)
  })

  it('answers an unknown script id with a 404 problem', async () => {
    const missing = await deleteScript(tokenA, '999999')
    expect(missing.status).toBe(404)
    expect(missing.body).toMatchObject({ title: 'Script Not Found', status: 404 })
  })
})
