import type { Context } from "hono"

import type { AuthService } from "../auth/auth-service.js"
import type { PasswordResetService } from "../auth/password-reset-service.js"
import type { FixedWindowRateLimiter } from "../rate-limit.js"
import type { CandleStore } from "../data/candle-store.js"
import type { FundingStore } from "../data/funding-store.js"
import type { LiveStream } from "../data/live-stream.js"
import type { StockFundamentalsService } from "../data/stock-fundamentals-service.js"
import type { StockOwnershipService } from "../data/stock-ownership-service.js"
import type { StockScoreService } from "../data/stock-score-service.js"
import type { SymbolSearchService } from "../data/symbol-search-service.js"
import type { ApiTokenService } from "../mcp/api-token-service.js"
import type { LayoutManagementService } from "../mcp/layout-management-service.js"
import type { PendingViewService } from "../mcp/pending-view-service.js"
import type { ResultService } from "../mcp/result-service.js"
import type { SeriesPlotService } from "../mcp/series-plot-service.js"
import type { AlertService } from "../workspace/alert-service.js"
import type { DrawingService } from "../workspace/drawing-service.js"
import type { FeedbackService } from "../workspace/feedback-service.js"
import type { LayoutService } from "../workspace/layout-service.js"
import type { PageRequest } from "../workspace/pagination.js"
import type { RoadmapService } from "../workspace/roadmap-service.js"
import type { ScriptAlertService } from "../workspace/script-alert-service.js"
import type { ScriptGrantService } from "../workspace/script-grant-service.js"
import type { ScriptService } from "../workspace/script-service.js"
import type { ShareService } from "../workspace/share-service.js"
import type { WatchlistService } from "../workspace/watchlist-service.js"
import type { CallerIdentity } from "./auth-guards.js"

export interface ApiDependencies {
  readonly authService: AuthService
  readonly candleStore: CandleStore
  readonly fundingStore: FundingStore
  readonly liveStream: LiveStream
  readonly layoutService: LayoutService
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
  readonly publicBaseUrl: string | undefined
  readonly jwtSecret: string
}

/** The two per-endpoint rate limiters. They are constructed once by
 * the composition root (their windows are process state) and shared
 * through the context; the endpoints that use them decide themselves
 * what a refusal means (a silent drop for password resets, a 429 for
 * roadmap votes), which is why they are not registrar middleware. */
export interface RouteLimiters {
  readonly passwordResetPerIp: FixedWindowRateLimiter
  readonly roadmapVotesPerIp: FixedWindowRateLimiter
}

/** What a route handler receives besides the per-request facade: the
 * composition root's dependencies and shared process state. Helper
 * functions are imported from their modules (http-problem,
 * request-readers, wire-mappers), not re-served through this object. */
export interface RouteContext {
  readonly deps: ApiDependencies
  readonly limiters: RouteLimiters
}

/** The per-request facade a route handler works through. The guard and
 * reader calls a handler makes through it are the same functions the
 * inline handlers called, bound to this request and to the route's
 * declared body limit. */
export interface RouteRequest {
  readonly context: Context
  userId(): Promise<number>
  caller(): Promise<CallerIdentity>
  optionalUserId(): Promise<number | undefined>
  jsonBody(): Promise<unknown>
  page(): PageRequest
  pathId(name: string): number | undefined
  clientKey(): string
}

export type RouteAuth = "public" | "user" | "caller"

export interface RouteDefinition {
  readonly method: "get" | "post" | "put" | "patch" | "delete"
  readonly path: string
  /** Which facade guard the handler uses. Declared as data so the route
   * inventory shows a route's requirement at a glance; the registrar
   * deliberately does not run it (see register-routes.ts). */
  readonly auth: RouteAuth
  readonly bodyLimit?: number
  readonly handler: (ctx: RouteContext, route: RouteRequest) => Promise<Response> | Response
}
