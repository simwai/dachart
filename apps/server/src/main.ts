// Startup order is a constraint: configuration validates before any side
// effect, and migrations complete before the server accepts traffic.
import { mkdirSync } from "node:fs"
import { dirname } from "node:path"

import type { CandleSource } from "@dachart/shared/candle-schemas.js"
import { createApiServer } from "./api/http-server.js"
import { AuthService } from "./auth/auth-service.js"
import { loadConfig } from "./config.js"
import { createDatabase, migrateDatabase } from "./db/client.js"
import { AlertEvaluator } from "./data/alert-evaluator.js"
import { ScriptAlertEvaluator } from "./data/script-alert-evaluator.js"
import { PineHostDataService } from "./data/pine-host-data-service.js"
import { ScriptAlertRunner } from "./data/script-alert-runner.js"
import { BybitAdapter } from "./data/bybit-adapter.js"
import { CandleStore } from "./data/candle-store.js"
import { CcxtAdapter } from "./data/ccxt-adapter.js"
import { CcxtExchangeRegistry } from "./data/ccxt-exchange-registry.js"
import { FundingStore } from "./data/funding-store.js"
import { type FundingDataSource } from "./data/funding-data-source.js"
import { LiveStream } from "./data/live-stream.js"
import { StockFundamentalsService } from "./data/stock-fundamentals-service.js"
import { StockOwnershipService } from "./data/stock-ownership-service.js"
import { StockScoreService } from "./data/stock-score-service.js"
import { SymbolSearchService } from "./data/symbol-search-service.js"
import { YahooAdapter } from "./data/yahoo-adapter.js"
import { PasswordResetService } from "./auth/password-reset-service.js"
import { createMailer } from "./mail/create-mailer.js"
import { ApiTokenService } from "./mcp/api-token-service.js"
import { LayoutManagementService } from "./mcp/layout-management-service.js"
import { PendingViewService } from "./mcp/pending-view-service.js"
import { ResultService } from "./mcp/result-service.js"
import { SeriesPlotService } from "./mcp/series-plot-service.js"
import { AlertService } from "./workspace/alert-service.js"
import { ScriptAlertService } from "./workspace/script-alert-service.js"
import { FeedbackService } from "./workspace/feedback-service.js"
import { RoadmapService } from "./workspace/roadmap-service.js"
import { DrawingService } from "./workspace/drawing-service.js"
import { LayoutService } from "./workspace/layout-service.js"
import { ScriptService } from "./workspace/script-service.js"
import { ScriptGrantService } from "./workspace/script-grant-service.js"
import { ShareService } from "./workspace/share-service.js"
import { WatchlistService } from "./workspace/watchlist-service.js"

const SHUTDOWN_TIMEOUT_MS = 5_000

async function start(): Promise<void> {
  const config = loadConfig()

  if (config.dbUrl.startsWith("file:")) {
    mkdirSync(dirname(config.dbUrl.slice("file:".length)), { recursive: true })
  }
  const db = createDatabase(config.dbUrl)
  await migrateDatabase(db)

  const bybit = new BybitAdapter({
    hostname: config.bybitHostname,
    httpsProxy: config.httpsProxy,
  })
  const yahoo = new YahooAdapter()
  // The pinned CCXT venues Simon named (2026-12-26): wired explicitly
  // because they serve streaming and funding on top of search and
  // candles. Binance is confined to its spot public-data host because
  // the main host refuses this location; its perpetuals stay honestly
  // unserved until that changes. Every other CCXT exchange is the
  // registry's: searchable once its market list loads without keys,
  // and chartable through an on-demand adapter (Simon's call,
  // 2026-12-28: everything CCXT has should be supported).
  const pinnedExchangeIds: readonly string[] = [
    "binance",
    "bitget",
    "gate",
    "bitfinex",
    "kraken",
    "krakenfutures",
    "okx",
  ]
  const ccxtAdapters = pinnedExchangeIds.map(
    (exchangeId) =>
      new CcxtAdapter({
        exchangeId,
        httpsProxy: config.httpsProxy,
        spotApiUrl:
          exchangeId === "binance" ? `https://${config.binanceHostname}/api/v3` : undefined,
      }),
  )
  const registry = new CcxtExchangeRegistry({
    httpsProxy: config.httpsProxy,
    pinnedAdapters: ccxtAdapters,
  })
  const authService = new AuthService(db, config.jwtSecret, config.adminEmails)
  const passwordResetService = new PasswordResetService(db, authService, createMailer(config))
  const candleStore = new CandleStore(db, bybit, yahoo, ccxtAdapters, (source) =>
    registry.adapterFor(source),
  )
  // The unified Kraken exchange and Binance are absent here on purpose:
  // unified Kraken serves no perpetuals, and Binance perpetuals are
  // unreachable from this location, so neither has funding to supply.
  // Kraken Futures is a separate source and registers below like the
  // other perpetual venues.
  const fundingSources: Partial<Record<CandleSource, FundingDataSource>> = { bybit }
  for (const exchangeId of ["bitget", "gate", "bitfinex", "krakenfutures", "okx"] as const) {
    const adapter = registry.adapterFor(exchangeId)
    if (adapter !== undefined) {
      fundingSources[exchangeId] = adapter
    }
  }
  const fundingStore = new FundingStore(db, fundingSources)
  const liveStream = new LiveStream(bybit, ccxtAdapters, (source) =>
    registry.streamingAdapterFor(source),
  )

  const symbolSearchService = new SymbolSearchService(bybit, yahoo, ccxtAdapters, registry)

  const layoutService = new LayoutService(db)
  const scriptService = new ScriptService(db)
  const alertService = new AlertService(db)
  const alertEvaluator = new AlertEvaluator(alertService, candleStore)
  const scriptAlertRunner = new ScriptAlertRunner()
  const scriptAlertService = new ScriptAlertService(
    db,
    scriptService,
    scriptAlertRunner,
    candleStore,
  )
  const scriptAlertEvaluator = new ScriptAlertEvaluator(
    scriptAlertService,
    scriptAlertRunner,
    candleStore,
    new PineHostDataService(candleStore),
  )

  const server = createApiServer({
    authService,
    candleStore,
    fundingStore,
    liveStream,
    layoutService,
    drawingService: new DrawingService(db),
    watchlistService: new WatchlistService(db),
    alertService,
    scriptAlertService,
    scriptService,
    symbolSearchService,
    stockFundamentalsService: new StockFundamentalsService(yahoo),
    stockScoreService: new StockScoreService(yahoo),
    stockOwnershipService: new StockOwnershipService(yahoo),
    apiTokenService: new ApiTokenService(db),
    layoutManagementService: new LayoutManagementService(layoutService, scriptService),
    resultService: new ResultService(db),
    seriesPlotService: new SeriesPlotService(db),
    pendingViewService: new PendingViewService(db),
    shareService: new ShareService(db, layoutService),
    scriptGrantService: new ScriptGrantService(db),
    passwordResetService,
    feedbackService: new FeedbackService(db),
    roadmapService: new RoadmapService(db),
    publicBaseUrl: config.publicBaseUrl,
    jwtSecret: config.jwtSecret,
  })

  await new Promise<void>((resolve) => {
    server.listen(config.port, resolve)
  })
  process.stderr.write(`dachart api listening on port ${config.port}\n`)
  alertEvaluator.start()
  scriptAlertEvaluator.start()
  // Off the request path on purpose: the first search after a restart
  // must not pay the cold catalogue load (see SymbolSearchService).
  void symbolSearchService.warmUp()

  let shuttingDown = false
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    alertEvaluator.stop()
    scriptAlertEvaluator.stop()
    const force = setTimeout(() => {
      process.stderr.write(`dachart api shutdown timed out after ${signal}\n`)
      process.exit(1)
    }, SHUTDOWN_TIMEOUT_MS)
    server.close(() => {
      clearTimeout(force)
      process.stderr.write(`dachart api stopped (${signal})\n`)
      process.exit(0)
    })
  }
  process.on("SIGINT", () => {
    shutdown("SIGINT")
  })
  process.on("SIGTERM", () => {
    shutdown("SIGTERM")
  })
}

start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown startup failure"
  process.stderr.write(`dachart api failed to start: ${message}\n`)
  process.exit(1)
})
