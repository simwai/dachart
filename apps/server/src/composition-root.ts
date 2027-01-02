import 'reflect-metadata'

import { container, type DependencyContainer } from 'tsyringe'

import type { CandleSource } from '@dachart/shared/candle-schemas.js'

import type { ApiDependencies } from './api/api-dependencies.interface.js'
import { AuthService } from './auth/auth-service.js'
import { PasswordResetService } from './auth/password-reset-service.js'
import {
  ADMIN_EMAILS,
  BYBIT_ADAPTER,
  CANDLE_ADAPTER_RESOLVER,
  CCXT_ADAPTERS,
  CCXT_REGISTRY,
  DATA_SOURCE_PLUGINS,
  DATA_SOURCE_REGISTRY,
  DATABASE,
  FUNDING_SOURCES,
  JWT_SECRET,
  MAILER,
  NOW_MS,
  STREAMING_ADAPTER_RESOLVER,
  YAHOO_ADAPTER,
} from './composition-tokens.js'
import { type Database } from './db/database.type.js'
import { BybitAdapter } from './data/bybit-adapter.js'
import { CandleStore } from './data/candle-store.js'
import { HttpDatabentoHistoricalClient } from './data/databento-http-client.js'
import { createDatabentoPlugin } from './data/databento-plugin.js'
import { CcxtAdapter } from './data/ccxt-adapter.js'
import { CcxtExchangeRegistry } from './data/ccxt-exchange-registry.js'
import type { FundingDataSource } from './data/funding-data-source.interface.js'
import { FundingStore } from './data/funding-store.js'
import { LiveStream } from './data/live-stream.js'
import { DataSourceRegistry } from './data/data-source-registry.js'
import type { DataSourcePlugin } from './data/data-source-plugin.interface.js'
import { createOandaPlugin } from './data/oanda-plugin.js'
import { ScriptAlertRunner } from './data/script-alert-runner.js'
import { bybitPlugin, ccxtPlugin, yahooPlugin } from './data/wired-data-source-plugins.js'
import { StockFundamentalsService } from './data/stock-fundamentals-service.js'
import { StockOwnershipService } from './data/stock-ownership-service.js'
import { StockScoreService } from './data/stock-score-service.js'
import { SymbolSearchService } from './data/symbol-search-service.js'
import { YahooAdapter } from './data/yahoo-adapter.js'
import { createMailer } from './mail/create-mailer.js'
import { ApiTokenService } from './mcp/api-token-service.js'
import { LayoutManagementService } from './mcp/layout-management-service.js'
import { PendingViewService } from './mcp/pending-view-service.js'
import { ResultService } from './mcp/result-service.js'
import { SeriesPlotService } from './mcp/series-plot-service.js'
import type { ServerConfig } from './server-config.interface.js'
import { AlertService } from './workspace/alert-service.js'
import { DataSourceConnectionService } from './workspace/data-source-connection-service.js'
import { DrawingService } from './workspace/drawing-service.js'
import { FeedbackService } from './workspace/feedback-service.js'
import { LayoutService } from './workspace/layout-service.js'
import { ParamSetService } from './workspace/param-set-service.js'
import { CommunityBestService } from './workspace/community-best-service.js'
import { RoadmapService } from './workspace/roadmap-service.js'
import { CommunityService } from './workspace/community-service.js'
import { ScriptAlertService } from './workspace/script-alert-service.js'
import { ScriptGrantService } from './workspace/script-grant-service.js'
import { ScriptService } from './workspace/script-service.js'
import { ShareService } from './workspace/share-service.js'
import { WatchlistService } from './workspace/watchlist-service.js'

// The composition root: the one place that knows how the service graph
// is built. Configuration-derived values and the market-data adapters
// (option objects, arrays and resolver closures — nothing a container
// can infer) are constructed here and registered as instances; the
// services themselves are registered as singletons and constructed by
// the container from their @inject declarations. A child container is
// used so repeated composition (tests) never leaks registrations into
// the global one.
export function createApiContainer(db: Database, config: ServerConfig): DependencyContainer {
  const child = container.createChildContainer()

  const bybit = new BybitAdapter({
    hostname: config.bybitHostname,
    httpsProxy: config.httpsProxy,
  })
  const yahoo = new YahooAdapter()
  // The pinned CCXT venues Simon named (2026-12-26): wired explicitly
  // because they serve streaming and funding on top of search and
  // candles. Binance's primary instance is confined to its spot
  // public-data host because the main spot host refuses this
  // location; its perpetuals route through the adapter's unconfined
  // side instance (the futures host answers from here — job 13,
  // 2027-01-02). Every other CCXT exchange is the
  // registry's: searchable once its market list loads without keys,
  // and chartable through an on-demand adapter (Simon's call,
  // 2026-12-28: everything CCXT has should be supported).
  const pinnedExchangeIds: readonly string[] = [
    'binance',
    'bitget',
    'gate',
    'bitfinex',
    'kraken',
    'krakenfutures',
    'okx',
  ]
  const ccxtAdapters = pinnedExchangeIds.map(
    (exchangeId) =>
      new CcxtAdapter({
        exchangeId,
        httpsProxy: config.httpsProxy,
        spotApiUrl:
          exchangeId === 'binance' ? `https://${config.binanceHostname}/api/v3` : undefined,
      }),
  )
  const registry = new CcxtExchangeRegistry({
    httpsProxy: config.httpsProxy,
    pinnedAdapters: ccxtAdapters,
  })
  // The unified Kraken exchange is absent here on purpose: it
  // serves no perpetuals. Kraken Futures is a separate source and
  // registers below like the other perpetual venues. (Binance
  // perpetuals were once believed unreachable from here; that held
  // only for the dev sandbox — the production host reaches them,
  // and Binance funding registers below through its own adapter.)
  // The datasource plugin list: the one enumeration of market-data
  // sources. The wired adapters register as their plugins, and a new
  // source is one more entry here plus its adapter file -- consumers
  // read the registry built from this list, never a hand-kept list of
  // their own. OANDA is bring-your-own-token: its credential provider
  // resolves the connection service lazily (the service is a
  // container singleton registered below; the provider only runs at
  // request time) and answers with the requesting user's decrypted
  // credential, or undefined -- the adapter's silence signal -- for
  // guests and users who never connected a token.
  const dataSourcePlugins: readonly DataSourcePlugin[] = [
    bybitPlugin(bybit),
    ...ccxtAdapters.map((adapter) => ccxtPlugin(adapter)),
    createOandaPlugin({
      credentialProvider: async (userId) => {
        if (userId === undefined) {
          return undefined
        }
        const values = await child
          .resolve(DataSourceConnectionService)
          .storedCredentialValues(userId, 'oanda')
        const token = values?.['token']
        if (values === undefined || token === undefined || token.length === 0) {
          return undefined
        }
        return { token, environment: values['environment'] ?? 'practice' }
      },
    }),
    // Databento is bring-your-own-key like OANDA, but its adapter's
    // key seam does not thread the requesting user yet, so the
    // provider stays unconnected and the source stays silent until
    // that threading lands; the credential declaration and the
    // connection probe already work through the registry.
    createDatabentoPlugin({
      client: new HttpDatabentoHistoricalClient(),
      apiKeyProvider: async () => undefined,
      nowMs: Date.now,
    }),
    yahooPlugin(yahoo),
  ]
  const dataSourceRegistry = new DataSourceRegistry()
  for (const plugin of dataSourcePlugins) {
    dataSourceRegistry.register(plugin)
  }

  const fundingSources: Partial<Record<CandleSource, FundingDataSource>> = { bybit }
  for (const exchangeId of ['bitget', 'gate', 'krakenfutures', 'okx'] as const) {
    const adapter = registry.adapterFor(exchangeId)
    if (adapter !== undefined) {
      fundingSources[exchangeId] = adapter
    }
  }
  // Binance funding comes from a dedicated adapter instance: the
  // pinned Binance adapter is confined to the spot API (see its
  // spotApiUrl above), so it has no perpetual markets to fund
  // against, while this instance loads the full catalogue. Its
  // futures API answers from the production host and serves settled
  // funding back to each contract's inception (measured 2027-01-02;
  // the older belief that Binance perpetuals are unreachable held
  // only for this repo's dev sandbox). Bitfinex is not registered:
  // it serves no settled funding series (see FUNDING_SOURCES in
  // the shared candle helpers).
  fundingSources['binance'] = new CcxtAdapter({
    exchangeId: 'binance',
    httpsProxy: config.httpsProxy,
    spotApiUrl: undefined,
  })

  child.registerInstance(DATABASE, db)
  child.registerInstance(JWT_SECRET, config.jwtSecret)
  child.registerInstance(ADMIN_EMAILS, config.adminEmails)
  child.registerInstance(MAILER, createMailer(config))
  child.registerInstance(BYBIT_ADAPTER, bybit)
  child.registerInstance(YAHOO_ADAPTER, yahoo)
  child.registerInstance(CCXT_ADAPTERS, ccxtAdapters)
  child.registerInstance(CCXT_REGISTRY, registry)
  child.registerInstance(CANDLE_ADAPTER_RESOLVER, (source: CandleSource) =>
    registry.adapterFor(source),
  )
  child.registerInstance(STREAMING_ADAPTER_RESOLVER, (source: CandleSource) =>
    registry.streamingAdapterFor(source),
  )
  child.registerInstance(FUNDING_SOURCES, fundingSources)
  child.registerInstance(DATA_SOURCE_PLUGINS, dataSourcePlugins)
  child.registerInstance(DATA_SOURCE_REGISTRY, dataSourceRegistry)
  child.registerInstance(NOW_MS, Date.now)
  child.registerInstance(ScriptAlertRunner, new ScriptAlertRunner())

  child.registerSingleton(AuthService)
  child.registerSingleton(PasswordResetService)
  child.registerSingleton(CandleStore)
  child.registerSingleton(FundingStore)
  child.registerSingleton(LiveStream)
  child.registerSingleton(StockFundamentalsService)
  child.registerSingleton(StockOwnershipService)
  child.registerSingleton(StockScoreService)
  child.registerSingleton(SymbolSearchService)
  child.registerSingleton(ApiTokenService)
  child.registerSingleton(LayoutManagementService)
  child.registerSingleton(PendingViewService)
  child.registerSingleton(ResultService)
  child.registerSingleton(SeriesPlotService)
  child.registerSingleton(AlertService)
  child.registerSingleton(DrawingService)
  child.registerSingleton(FeedbackService)
  child.registerSingleton(LayoutService)
  child.registerSingleton(ParamSetService)
  child.registerSingleton(CommunityBestService)
  child.registerSingleton(RoadmapService)
  child.registerSingleton(CommunityService)
  child.registerSingleton(ScriptAlertService)
  child.registerSingleton(ScriptGrantService)
  child.registerSingleton(ScriptService)
  child.registerSingleton(ShareService)
  child.registerSingleton(WatchlistService)
  child.registerSingleton(DataSourceConnectionService)

  return child
}

// ApiDependencies stays the typed surface the API layer consumes; this
// is the one place it is assembled, by resolving the singletons the
// container built. publicBaseUrl bypasses the container on purpose: it
// is legitimately undefined (share links then fall back to the request
// origin), and tsyringe treats an undefined registered instance as no
// registration and refuses to resolve it.
export function resolveApiDependencies(
  child: DependencyContainer,
  config: ServerConfig,
): ApiDependencies {
  return {
    authService: child.resolve(AuthService),
    candleStore: child.resolve(CandleStore),
    fundingStore: child.resolve(FundingStore),
    liveStream: child.resolve(LiveStream),
    stockFundamentalsService: child.resolve(StockFundamentalsService),
    stockOwnershipService: child.resolve(StockOwnershipService),
    stockScoreService: child.resolve(StockScoreService),
    symbolSearchService: child.resolve(SymbolSearchService),
    apiTokenService: child.resolve(ApiTokenService),
    layoutManagementService: child.resolve(LayoutManagementService),
    pendingViewService: child.resolve(PendingViewService),
    resultService: child.resolve(ResultService),
    seriesPlotService: child.resolve(SeriesPlotService),
    alertService: child.resolve(AlertService),
    drawingService: child.resolve(DrawingService),
    feedbackService: child.resolve(FeedbackService),
    layoutService: child.resolve(LayoutService),
    paramSetService: child.resolve(ParamSetService),
    communityBestService: child.resolve(CommunityBestService),
    roadmapService: child.resolve(RoadmapService),
    communityService: child.resolve(CommunityService),
    scriptAlertService: child.resolve(ScriptAlertService),
    scriptGrantService: child.resolve(ScriptGrantService),
    scriptService: child.resolve(ScriptService),
    shareService: child.resolve(ShareService),
    watchlistService: child.resolve(WatchlistService),
    dataSourceConnectionService: child.resolve(DataSourceConnectionService),
    passwordResetService: child.resolve(PasswordResetService),
    publicBaseUrl: config.publicBaseUrl,
    jwtSecret: child.resolve(JWT_SECRET),
  }
}
