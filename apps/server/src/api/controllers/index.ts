import { type ControllerClass } from '../routing/route-table-entry.interface.js'
import { AlertsController } from './alerts-controller.js'
import { CommunityController } from './community-controller.js'
import { ApiTokensController } from './api-tokens-controller.js'
import { DataSourcesController } from './data-sources-controller.js'
import { AuthController } from './auth-controller.js'
import { FeedbackController } from './feedback-controller.js'
import { FundamentalsController } from './fundamentals-controller.js'
import { HealthController } from './health-controller.js'
import { LayoutsController } from './layouts-controller.js'
import { MarketDataController } from './market-data-controller.js'
import { McpController } from './mcp-controller.js'
import { ParamSetsController } from './param-sets-controller.js'
import { PendingViewController } from './pending-view-controller.js'
import { ResultsController } from './results-controller.js'
import { RoadmapController } from './roadmap-controller.js'
import { ScriptAlertsController } from './script-alerts-controller.js'
import { ScriptsController } from './scripts-controller.js'
import { SeriesPlotsController } from './series-plots-controller.js'
import { SharesController } from './shares-controller.js'
import { SymbolsController } from './symbols-controller.js'
import { WatchlistController } from './watchlist-controller.js'

// The controller classes the startup scan reads the route table from.
// Listing a class here only makes its routes known; the class is
// instantiated lazily on the first request for one of its routes.
export const controllers: readonly ControllerClass[] = [
  HealthController,
  AuthController,
  AlertsController,
  ApiTokensController,
  DataSourcesController,
  MarketDataController,
  FundamentalsController,
  FeedbackController,
  LayoutsController,
  ParamSetsController,
  McpController,
  PendingViewController,
  ResultsController,
  RoadmapController,
  ScriptsController,
  ScriptAlertsController,
  SeriesPlotsController,
  SharesController,
  SymbolsController,
  WatchlistController,
  CommunityController,
]
