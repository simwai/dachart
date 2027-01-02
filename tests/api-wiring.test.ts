// The composition root is the one place the service graph is built;
// this test proves the tsyringe wiring resolves every ApiDependencies
// service, that each registration is a singleton (the graph shares one
// LayoutService between the layouts API, the share service and the MCP
// layout manager — resolving twice must not fork it), and that the
// assembled ApiDependencies surface carries exactly those instances.

import { describe, expect, it } from 'vitest'

import { createApiContainer, resolveApiDependencies } from '../apps/server/src/composition-root.js'
import { createDatabase, migrateDatabase } from '../apps/server/src/db/client.js'
import type { ServerConfig } from '../apps/server/src/server-config.interface.js'
import { AuthService } from '../apps/server/src/auth/auth-service.js'
import { PasswordResetService } from '../apps/server/src/auth/password-reset-service.js'
import { CandleStore } from '../apps/server/src/data/candle-store.js'
import { FundingStore } from '../apps/server/src/data/funding-store.js'
import { LiveStream } from '../apps/server/src/data/live-stream.js'
import { ScriptAlertRunner } from '../apps/server/src/data/script-alert-runner.js'
import { StockFundamentalsService } from '../apps/server/src/data/stock-fundamentals-service.js'
import { StockOwnershipService } from '../apps/server/src/data/stock-ownership-service.js'
import { StockScoreService } from '../apps/server/src/data/stock-score-service.js'
import { SymbolSearchService } from '../apps/server/src/data/symbol-search-service.js'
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
import { ScriptAlertService } from '../apps/server/src/workspace/script-alert-service.js'
import { ScriptGrantService } from '../apps/server/src/workspace/script-grant-service.js'
import { ScriptService } from '../apps/server/src/workspace/script-service.js'
import { ShareService } from '../apps/server/src/workspace/share-service.js'
import { WatchlistService } from '../apps/server/src/workspace/watchlist-service.js'

const SERVICE_CLASSES = [
  AuthService,
  PasswordResetService,
  CandleStore,
  FundingStore,
  LiveStream,
  StockFundamentalsService,
  StockOwnershipService,
  StockScoreService,
  SymbolSearchService,
  ApiTokenService,
  LayoutManagementService,
  PendingViewService,
  ResultService,
  SeriesPlotService,
  AlertService,
  DrawingService,
  FeedbackService,
  LayoutService,
  RoadmapService,
  ScriptAlertService,
  ScriptGrantService,
  ScriptService,
  ShareService,
  WatchlistService,
] as const

function testConfig(): ServerConfig {
  return {
    port: 0,
    jwtSecret: 'wiring-test-secret',
    dbUrl: 'file::memory:?cache=shared',
    bybitHostname: 'api.bybit.com',
    binanceHostname: 'data-api.binance.vision',
    httpsProxy: undefined,
    publicBaseUrl: 'http://localhost',
    adminEmails: [],
    smtp: undefined,
    mailFrom: undefined,
  }
}

describe('api composition root', () => {
  it('resolves every service as a singleton and assembles the full surface', async () => {
    const db = createDatabase('file::memory:?cache=shared')
    await migrateDatabase(db)
    const child = createApiContainer(db, testConfig())

    for (const klass of SERVICE_CLASSES) {
      const first = child.resolve(klass)
      expect(first).toBeInstanceOf(klass)
      expect(child.resolve(klass)).toBe(first)
    }
    expect(child.resolve(ScriptAlertRunner)).toBeInstanceOf(ScriptAlertRunner)

    const deps = resolveApiDependencies(child, testConfig())
    expect(deps.authService).toBe(child.resolve(AuthService))
    expect(deps.passwordResetService).toBe(child.resolve(PasswordResetService))
    expect(deps.candleStore).toBe(child.resolve(CandleStore))
    expect(deps.fundingStore).toBe(child.resolve(FundingStore))
    expect(deps.liveStream).toBe(child.resolve(LiveStream))
    expect(deps.stockFundamentalsService).toBe(child.resolve(StockFundamentalsService))
    expect(deps.stockOwnershipService).toBe(child.resolve(StockOwnershipService))
    expect(deps.stockScoreService).toBe(child.resolve(StockScoreService))
    expect(deps.symbolSearchService).toBe(child.resolve(SymbolSearchService))
    expect(deps.apiTokenService).toBe(child.resolve(ApiTokenService))
    expect(deps.layoutManagementService).toBe(child.resolve(LayoutManagementService))
    expect(deps.pendingViewService).toBe(child.resolve(PendingViewService))
    expect(deps.resultService).toBe(child.resolve(ResultService))
    expect(deps.seriesPlotService).toBe(child.resolve(SeriesPlotService))
    expect(deps.alertService).toBe(child.resolve(AlertService))
    expect(deps.drawingService).toBe(child.resolve(DrawingService))
    expect(deps.feedbackService).toBe(child.resolve(FeedbackService))
    expect(deps.layoutService).toBe(child.resolve(LayoutService))
    expect(deps.roadmapService).toBe(child.resolve(RoadmapService))
    expect(deps.scriptAlertService).toBe(child.resolve(ScriptAlertService))
    expect(deps.scriptGrantService).toBe(child.resolve(ScriptGrantService))
    expect(deps.scriptService).toBe(child.resolve(ScriptService))
    expect(deps.shareService).toBe(child.resolve(ShareService))
    expect(deps.watchlistService).toBe(child.resolve(WatchlistService))
    expect(deps.jwtSecret).toBe('wiring-test-secret')
    expect(deps.publicBaseUrl).toBe('http://localhost')
    await db.destroy()
  })

  it('assembles the surface when publicBaseUrl is not configured', async () => {
    // Regression: an undefined publicBaseUrl registered as a container
    // instance made tsyringe refuse the resolution ("TypeInfo not known
    // for undefined") and the API would not start in any environment
    // without DACHART_PUBLIC_BASE_URL.
    const db = createDatabase('file::memory:?cache=shared')
    await migrateDatabase(db)
    const config = { ...testConfig(), publicBaseUrl: undefined }
    const deps = resolveApiDependencies(createApiContainer(db, config), config)
    expect(deps.publicBaseUrl).toBeUndefined()
    expect(deps.authService).toBeInstanceOf(AuthService)
    await db.destroy()
  })
})
