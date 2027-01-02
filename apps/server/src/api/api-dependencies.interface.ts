import { type AuthService } from '../auth/auth-service.js'
import { type PasswordResetService } from '../auth/password-reset-service.js'
import { type CandleStore } from '../data/candle-store.js'
import { type FundingStore } from '../data/funding-store.js'
import { type LiveStream } from '../data/live-stream.js'
import { type StockFundamentalsService } from '../data/stock-fundamentals-service.js'
import { type StockOwnershipService } from '../data/stock-ownership-service.js'
import { type StockScoreService } from '../data/stock-score-service.js'
import { type SymbolSearchService } from '../data/symbol-search-service.js'
import { type ApiTokenService } from '../mcp/api-token-service.js'
import { type LayoutManagementService } from '../mcp/layout-management-service.js'
import { type PendingViewService } from '../mcp/pending-view-service.js'
import { type ResultService } from '../mcp/result-service.js'
import { type SeriesPlotService } from '../mcp/series-plot-service.js'
import { type AlertService } from '../workspace/alert-service.js'
import { type DrawingService } from '../workspace/drawing-service.js'
import { type FeedbackService } from '../workspace/feedback-service.js'
import { type LayoutService } from '../workspace/layout-service.js'
import { type ParamSetService } from '../workspace/param-set-service.js'
import { type CommunityBestService } from '../workspace/community-best-service.js'
import { type RoadmapService } from '../workspace/roadmap-service.js'
import { type CommunityService } from '../workspace/community-service.js'
import { type ScriptAlertService } from '../workspace/script-alert-service.js'
import { type ScriptGrantService } from '../workspace/script-grant-service.js'
import { type ScriptService } from '../workspace/script-service.js'
import { type ShareService } from '../workspace/share-service.js'
import { type WatchlistService } from '../workspace/watchlist-service.js'
import { type DataSourceConnectionService } from '../workspace/data-source-connection-service.js'

export interface ApiDependencies {
  readonly authService: AuthService
  readonly candleStore: CandleStore
  readonly fundingStore: FundingStore
  readonly liveStream: LiveStream
  readonly layoutService: LayoutService
  readonly paramSetService: ParamSetService
  readonly communityBestService: CommunityBestService
  readonly drawingService: DrawingService
  readonly watchlistService: WatchlistService
  readonly alertService: AlertService
  readonly scriptAlertService: ScriptAlertService
  readonly scriptService: ScriptService
  readonly symbolSearchService: SymbolSearchService
  readonly stockFundamentalsService: StockFundamentalsService
  readonly stockScoreService: StockScoreService
  readonly stockOwnershipService: StockOwnershipService
  readonly apiTokenService: ApiTokenService
  readonly layoutManagementService: LayoutManagementService
  readonly resultService: ResultService
  readonly seriesPlotService: SeriesPlotService
  readonly pendingViewService: PendingViewService
  readonly shareService: ShareService
  readonly scriptGrantService: ScriptGrantService
  readonly passwordResetService: PasswordResetService
  readonly feedbackService: FeedbackService
  readonly roadmapService: RoadmapService
  readonly communityService: CommunityService
  readonly dataSourceConnectionService: DataSourceConnectionService
  readonly publicBaseUrl: string | undefined
  readonly jwtSecret: string
}
