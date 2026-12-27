// Startup order is a constraint: configuration validates before any side
// effect, and migrations complete before the server accepts traffic.
import { mkdirSync } from "node:fs"
import { dirname } from "node:path"

import type { CandleSource } from "../shared/candle.js"
import { createApiServer } from "./api/http-server.js"
import { AuthService } from "./auth/auth-service.js"
import { loadConfig } from "./config.js"
import { createDatabase, migrateDatabase } from "./db/client.js"
import { AlertEvaluator } from "./data/alert-evaluator.js"
import { BybitAdapter } from "./data/bybit-adapter.js"
import { CandleStore } from "./data/candle-store.js"
import { CcxtAdapter, type CcxtExchangeId } from "./data/ccxt-adapter.js"
import { FundingStore, type FundingDataSource } from "./data/funding-store.js"
import { LiveStream } from "./data/live-stream.js"
import { SymbolSearchService } from "./data/symbol-search-service.js"
import { YahooAdapter } from "./data/yahoo-adapter.js"
import { ApiTokenService } from "./mcp/api-token-service.js"
import { LayoutManagementService } from "./mcp/layout-management-service.js"
import { PendingViewService } from "./mcp/pending-view-service.js"
import { ResultService } from "./mcp/result-service.js"
import { SeriesPlotService } from "./mcp/series-plot-service.js"
import { AlertService } from "./workspace/alert-service.js"
import { DrawingService } from "./workspace/drawing-service.js"
import { LayoutService } from "./workspace/layout-service.js"
import { ScriptService } from "./workspace/script-service.js"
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
  // The enabled CCXT set Simon named (2026-12-26). Binance is confined
  // to its spot public-data host because the main host refuses this
  // location; its perpetuals stay honestly unserved until that changes.
  const ccxtExchangeIds: readonly CcxtExchangeId[] = [
    "binance",
    "bitget",
    "gate",
    "bitfinex",
    "kraken",
    "krakenfutures",
    "okx",
  ]
  const ccxtAdapters = ccxtExchangeIds.map(
    (exchangeId) =>
      new CcxtAdapter({
        exchangeId,
        httpsProxy: config.httpsProxy,
        spotApiUrl:
          exchangeId === "binance" ? `https://${config.binanceHostname}/api/v3` : undefined,
      }),
  )
  const ccxtById = new Map(ccxtAdapters.map((adapter) => [adapter.source, adapter]))
  const authService = new AuthService(db, config.jwtSecret)
  const candleStore = new CandleStore(db, bybit, yahoo, ccxtAdapters)
  // The unified Kraken exchange and Binance are absent here on purpose:
  // unified Kraken serves no perpetuals, and Binance perpetuals are
  // unreachable from this location, so neither has funding to supply.
  // Kraken Futures is a separate source and registers below like the
  // other perpetual venues.
  const fundingSources: Partial<Record<CandleSource, FundingDataSource>> = { bybit }
  for (const exchangeId of ["bitget", "gate", "bitfinex", "krakenfutures", "okx"] as const) {
    const adapter = ccxtById.get(exchangeId)
    if (adapter !== undefined) {
      fundingSources[exchangeId] = adapter
    }
  }
  const fundingStore = new FundingStore(db, fundingSources)
  const liveStream = new LiveStream(bybit, ccxtAdapters)

  const layoutService = new LayoutService(db)
  const scriptService = new ScriptService(db)
  const alertService = new AlertService(db)
  const alertEvaluator = new AlertEvaluator(alertService, candleStore)

  const server = createApiServer({
    authService,
    candleStore,
    fundingStore,
    liveStream,
    layoutService,
    drawingService: new DrawingService(db),
    watchlistService: new WatchlistService(db),
    alertService,
    scriptService,
    symbolSearchService: new SymbolSearchService(bybit, yahoo, ccxtAdapters),
    apiTokenService: new ApiTokenService(db),
    layoutManagementService: new LayoutManagementService(layoutService, scriptService),
    resultService: new ResultService(db),
    seriesPlotService: new SeriesPlotService(db),
    pendingViewService: new PendingViewService(db),
    jwtSecret: config.jwtSecret,
  })

  await new Promise<void>((resolve) => {
    server.listen(config.port, resolve)
  })
  process.stderr.write(`dachart api listening on port ${config.port}\n`)
  alertEvaluator.start()

  let shuttingDown = false
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    alertEvaluator.stop()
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
