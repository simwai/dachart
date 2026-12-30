import { createServer, type IncomingMessage, type Server } from "node:http"
import type { Duplex } from "node:stream"

import { getRequestListener } from "@hono/node-server"
import { Hono } from "hono"
import { WebSocketServer } from "ws"

import {
  addWatchlistItemRequestSchema,
  createAlertRequestSchema,
  createScriptAlertRequestSchema,
  parseStreamClientMessage,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  submitFeedbackRequestSchema,
  updateAlertRequestSchema,
  type AlertListResponse,
  type AlertTriggerListResponse,
  type CandleSeriesResponse,
  type DrawingsResponse,
  type FeedbackListResponse,
  type FundingHistoryResponse,
  type LayoutListResponse,
  type ScriptAlertConditionsResponse,
  type ScriptAlertListResponse,
  type ScriptAlertTriggerListResponse,
  type ScriptListResponse,
  type SymbolSearchResponse,
  type WatchlistResponse,
} from "../../shared/api-types.js"
import {
  CRYPTO_TIMEFRAMES,
  STOCK_TIMEFRAMES,
  SYMBOL_ID_PATTERN,
  parseCandleSource,
} from "../../shared/candle.js"
import { MAX_DRAWINGS_PER_LAYOUT } from "../../shared/drawing.js"
import {
  addDrawingRequestSchema,
  addIndicatorRequestSchema,
  consumePendingViewRequestSchema,
  createApiTokenRequestSchema,
  createMcpLayoutRequestSchema,
  openChartRequestSchema,
  pushResultRequestSchema,
  pushSeriesRequestSchema,
  removeIndicatorRequestSchema,
  setPaneSymbolRequestSchema,
  type AddDrawingRequest,
  type ApiTokenView,
  type CreateApiTokenResponse,
  type McpLayoutDetailView,
  type McpLayoutSummaryView,
  type PendingViewView,
  type ResultDetailView,
  type ResultSummaryView,
  type SeriesPlotView,
} from "../../shared/results.js"
import {
  createScriptGrantRequestSchema,
  publishShareSnapshotRequestSchema,
  shareTokenSchema,
  type ScriptAccessResponse,
  type ScriptGrantView,
  type ShareLinkView,
  type ShareView,
} from "../../shared/share.js"
import { validateEmail, type AuthService } from "../auth/auth-service.js"
import type { PasswordResetService } from "../auth/password-reset-service.js"
import { verifyAccessToken } from "../auth/token.js"
import type { CandleStore } from "../data/candle-store.js"
import type { FundingStore } from "../data/funding-store.js"
import type { LiveStream } from "../data/live-stream.js"
import type { SymbolSearchService } from "../data/symbol-search-service.js"
import { HttpProblem, problemFromUnknown } from "../errors.js"
import { FixedWindowRateLimiter } from "../rate-limit.js"
import type { ApiTokenService } from "../mcp/api-token-service.js"
import type { LayoutManagementService } from "../mcp/layout-management-service.js"
import type { PendingViewService } from "../mcp/pending-view-service.js"
import type { ResultService } from "../mcp/result-service.js"
import type { SeriesPlotService } from "../mcp/series-plot-service.js"
import type { AlertService } from "../workspace/alert-service.js"
import type { ScriptAlertService } from "../workspace/script-alert-service.js"
import type { DrawingService } from "../workspace/drawing-service.js"
import type { LayoutService } from "../workspace/layout-service.js"
import type { ScriptService } from "../workspace/script-service.js"
import type { FeedbackService } from "../workspace/feedback-service.js"
import {
  castRoadmapVoteRequestSchema,
  type RoadmapResponse,
  type RoadmapVoteResponse,
} from "../../shared/roadmap.js"
import type { RoadmapService } from "../workspace/roadmap-service.js"
import type { ScriptGrantService } from "../workspace/script-grant-service.js"
import type { ShareService } from "../workspace/share-service.js"
import type { WatchlistService } from "../workspace/watchlist-service.js"
import {
  clientKey,
  optionalUserId,
  readRefreshCookie,
  requireCaller,
  requireUserId,
  withClearedRefreshCookie,
  withRefreshCookie,
} from "./auth-guards.js"
import { jsonResponse, notFoundProblem, problemResponse } from "./http-problem.js"
import {
  MAX_DRAWINGS_BODY_BYTES,
  MAX_LAYOUT_BODY_BYTES,
  MAX_RESULT_BODY_BYTES,
  MAX_SCRIPT_BODY_BYTES,
  MAX_SERIES_BODY_BYTES,
  MAX_SNAPSHOT_BODY_BYTES,
  readAuthRequest,
  readCryptoSource,
  readFundingRange,
  readJsonBody,
  readPageRequest,
  readPathId,
  readSaveDrawingsRequest,
  readSaveLayoutRequest,
  readSaveScriptRequest,
  readSymbolId,
} from "./request-readers.js"
import {
  alertToWire,
  alertTriggerToWire,
  authToWire,
  drawingsToWire,
  feedbackToWire,
  layoutToWire,
  pageToWire,
  scriptAlertToWire,
  scriptAlertTriggerToWire,
  scriptToWire,
  shareBaseUrl,
  shareLinkToWire,
  shareNotFound,
  userToWire,
  watchlistItemToWire,
} from "./wire-mappers.js"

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

const MAX_RESET_REQUESTS_PER_IP_PER_HOUR = 10
// Votes are one per feature per browser, so an honest IP needs a
// handful per hour; the limit only has to stop scripted stuffing,
// including the many honest voters who can share one NAT address.
const MAX_ROADMAP_VOTES_PER_IP_PER_HOUR = 120

function createApp(deps: ApiDependencies): Hono {
  const app = new Hono()
  const resetIpLimiter = new FixedWindowRateLimiter(MAX_RESET_REQUESTS_PER_IP_PER_HOUR, 3600)
  const roadmapVoteIpLimiter = new FixedWindowRateLimiter(MAX_ROADMAP_VOTES_PER_IP_PER_HOUR, 3600)

  app.onError((error, c) => problemResponse(c, problemFromUnknown(error, c.req.path)))
  app.notFound((c) => problemResponse(c, notFoundProblem(c).toProblem(c.req.path)))

  app.get("/api/v1/health", () => jsonResponse(200, { status: "ok" }))

  app.post("/api/v1/auth/register", async (c) => {
    const credentials = readAuthRequest(await readJsonBody(c))
    const result = await deps.authService.register(credentials.email, credentials.password)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return withRefreshCookie(
      jsonResponse(201, authToWire(result.value.auth)),
      result.value.refreshToken,
    )
  })

  app.post("/api/v1/auth/login", async (c) => {
    const credentials = readAuthRequest(await readJsonBody(c))
    const result = await deps.authService.login(credentials.email, credentials.password)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return withRefreshCookie(
      jsonResponse(200, authToWire(result.value.auth)),
      result.value.refreshToken,
    )
  })

  app.post("/api/v1/auth/refresh", async (c) => {
    const refreshToken = readRefreshCookie(c)
    if (refreshToken === undefined) {
      return withClearedRefreshCookie(
        problemResponse(
          c,
          new HttpProblem(
            401,
            "Invalid Refresh Token",
            "The refresh session is not valid.",
          ).toProblem(c.req.path),
        ),
      )
    }
    const result = await deps.authService.refreshSession(refreshToken)
    if (!result.ok) {
      // A rejected cookie is dead weight; clearing it stops the client
      // from retrying the same token on every boot.
      return withClearedRefreshCookie(problemResponse(c, result.error.toProblem(c.req.path)))
    }
    return withRefreshCookie(
      jsonResponse(200, authToWire(result.value.auth)),
      result.value.refreshToken,
    )
  })

  app.post("/api/v1/auth/logout", async (c) => {
    const refreshToken = readRefreshCookie(c)
    if (refreshToken !== undefined) {
      await deps.authService.revokeSession(refreshToken)
    }
    return withClearedRefreshCookie(new Response(null, { status: 204 }))
  })

  app.get("/api/v1/auth/me", async (c) => {
    const userId = await requireUserId(deps, c)
    const result = await deps.authService.me(userId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, userToWire(result.value))
  })

  // The answer is the same whether the email has an account, the
  // address is malformed, or the rate limit has quietly stopped the
  // work: anything else would turn this endpoint into an account
  // oracle. Only a body that is not even the right shape is a 400.
  app.post("/api/v1/auth/password-reset/request", async (c) => {
    const parsed = passwordResetRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with an email.")
    }
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (
      resetIpLimiter.allow(clientKey(c), nowSeconds) &&
      validateEmail(parsed.data.email) === undefined
    ) {
      await deps.passwordResetService.requestReset(parsed.data.email, shareBaseUrl(deps, c))
    }
    return jsonResponse(202, { accepted: true })
  })

  app.post("/api/v1/auth/password-reset/confirm", async (c) => {
    const parsed = passwordResetConfirmSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a token and a password.",
      )
    }
    const result = await deps.passwordResetService.confirmReset(
      parsed.data.token,
      parsed.data.password,
    )
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, { reset: true })
  })

  app.post("/api/v1/feedback", async (c) => {
    const parsed = submitFeedbackRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a category (bug, idea or other) and a message.",
      )
    }
    const userId = await optionalUserId(deps, c)
    const result = await deps.feedbackService.submit({
      userId,
      email: parsed.data.email,
      category: parsed.data.category,
      message: parsed.data.message,
    })
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(201, feedbackToWire(result.value))
  })

  // The feedback inbox is operator-only: the admin list comes from the
  // server configuration, never from anything a client can send.
  app.get("/api/v1/feedback", async (c) => {
    const userId = await requireUserId(deps, c)
    const me = await deps.authService.me(userId)
    if (!me.ok) {
      return problemResponse(c, me.error.toProblem(c.req.path))
    }
    if (!me.value.isAdmin) {
      return problemResponse(
        c,
        new HttpProblem(403, "Forbidden", "The feedback inbox is not available.").toProblem(
          c.req.path,
        ),
      )
    }
    const page = await deps.feedbackService.list(readPageRequest(c))
    const body: FeedbackListResponse = pageToWire(page, feedbackToWire)
    return jsonResponse(200, body)
  })

  // The roadmap is public by design: the landing page renders it for
  // signed-out visitors, and voting needs no account — the browser's
  // random voter id plus the per-IP limiter keep it to one vote per
  // feature per browser without turning a vote into a signup.
  app.get("/api/v1/roadmap", async (c) => {
    const body: RoadmapResponse = { features: await deps.roadmapService.listFeatures() }
    return jsonResponse(200, body)
  })

  app.post("/api/v1/roadmap/votes", async (c) => {
    const parsed = castRoadmapVoteRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a featureId and a voterId.",
      )
    }
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (!roadmapVoteIpLimiter.allow(clientKey(c), nowSeconds)) {
      throw new HttpProblem(
        429,
        "Too Many Votes",
        "Too many votes from this address; try again later.",
      )
    }
    const result = await deps.roadmapService.castVote(parsed.data.featureId, parsed.data.voterId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: RoadmapVoteResponse = result.value
    return jsonResponse(body.counted ? 201 : 200, body)
  })

  // Market data is public upstream data (exchange and Yahoo feeds)
  // and carries nothing user-bound, so these routes answer guests as
  // well: a present token must verify, an absent one just means the
  // caller charts without an account.
  app.get("/api/v1/candles/crypto", async (c) => {
    await optionalUserId(deps, c)
    const symbolId = readSymbolId(c)
    const timeframe = c.req.query("timeframe") ?? "1h"
    if (!CRYPTO_TIMEFRAMES.includes(timeframe)) {
      throw new HttpProblem(
        400,
        "Invalid Timeframe",
        `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
      )
    }
    const limitRaw = Number(c.req.query("limit") ?? "500")
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500
    const source = readCryptoSource(c)
    const endRaw = c.req.query("end")
    let endMs: number | undefined
    if (endRaw !== undefined) {
      const parsedEnd = Number(endRaw)
      if (!Number.isInteger(parsedEnd) || parsedEnd <= 0) {
        throw new HttpProblem(400, "Invalid End", "Query parameter end must be epoch milliseconds.")
      }
      endMs = parsedEnd
    }
    const result =
      endMs === undefined
        ? await deps.candleStore.cryptoHistory(symbolId, timeframe, limit, source)
        : await deps.candleStore.cryptoHistoryBefore(symbolId, timeframe, limit, endMs, source)
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The crypto data source did not answer.")
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
    return jsonResponse(200, body)
  })

  app.get("/api/v1/funding/crypto", async (c) => {
    await optionalUserId(deps, c)
    const symbolId = readSymbolId(c)
    const { sinceMs, untilMs } = readFundingRange(c)
    const source = readCryptoSource(c)
    const result = await deps.fundingStore.history(symbolId, sinceMs, untilMs, source)
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The funding data source did not answer.")
    }
    const body: FundingHistoryResponse = { symbolId, points: result.value }
    return jsonResponse(200, body)
  })

  app.get("/api/v1/candles/stock", async (c) => {
    await optionalUserId(deps, c)
    const symbolId = readSymbolId(c)
    const timeframe = c.req.query("timeframe") ?? "1d"
    if (!STOCK_TIMEFRAMES.includes(timeframe)) {
      throw new HttpProblem(
        400,
        "Invalid Timeframe",
        `timeframe must be one of ${STOCK_TIMEFRAMES.join(", ")} for stock symbols.`,
      )
    }
    const limitRaw = Number(c.req.query("limit") ?? "500")
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500
    const endRaw = c.req.query("end")
    let endMs: number | undefined
    if (endRaw !== undefined) {
      const parsedEnd = Number(endRaw)
      if (!Number.isInteger(parsedEnd) || parsedEnd <= 0) {
        throw new HttpProblem(400, "Invalid End", "Query parameter end must be epoch milliseconds.")
      }
      endMs = parsedEnd
    }
    const result =
      endMs === undefined
        ? await deps.candleStore.stockHistory(symbolId, timeframe, limit)
        : await deps.candleStore.stockHistoryBefore(symbolId, timeframe, limit, endMs)
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer.")
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
    return jsonResponse(200, body)
  })

  app.get("/api/v1/symbols/search", async (c) => {
    await optionalUserId(deps, c)
    const query = (c.req.query("q") ?? "").trim()
    if (query.length < 1 || query.length > 32) {
      throw new HttpProblem(400, "Invalid Query", "Query parameter q must be 1 to 32 characters.")
    }
    // The caller's current source is a ranking hint only (its hits lead
    // their match tier), so an unparseable value is ignored rather
    // than failing a search that would otherwise work.
    const preferred = parseCandleSource(c.req.query("source"))
    const result = await deps.symbolSearchService.search(query, preferred)
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "No symbol source answered.")
    }
    const body: SymbolSearchResponse = { results: result.value }
    return jsonResponse(200, body)
  })

  app.get("/api/v1/layouts", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const page = await deps.layoutService.list(userId, readPageRequest(c))
    const body: LayoutListResponse = pageToWire(page, layoutToWire)
    return jsonResponse(200, body)
  })

  app.post("/api/v1/layouts", async (c) => {
    const userId = await requireUserId(deps, c)
    const request = readSaveLayoutRequest(await readJsonBody(c, MAX_LAYOUT_BODY_BYTES))
    const result = await deps.layoutService.create(userId, request.name, request.state)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(201, layoutToWire(result.value))
  })

  app.get("/api/v1/layouts/:id/drawings", async (c) => {
    const layoutId = readPathId(c.req.param("id"))
    if (layoutId === undefined) {
      throw notFoundProblem(c)
    }
    const { userId } = await requireCaller(deps, c)
    const result = await deps.drawingService.get(userId, layoutId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: DrawingsResponse = drawingsToWire(result.value)
    return jsonResponse(200, body)
  })

  app.put("/api/v1/layouts/:id/drawings", async (c) => {
    const layoutId = readPathId(c.req.param("id"))
    if (layoutId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const request = readSaveDrawingsRequest(await readJsonBody(c, MAX_DRAWINGS_BODY_BYTES))
    const result = await deps.drawingService.replace(userId, layoutId, {
      drawings: request.drawings,
    })
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: DrawingsResponse = drawingsToWire(result.value)
    return jsonResponse(200, body)
  })

  app.put("/api/v1/layouts/:id", async (c) => {
    const layoutId = readPathId(c.req.param("id"))
    if (layoutId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const request = readSaveLayoutRequest(await readJsonBody(c, MAX_LAYOUT_BODY_BYTES))
    const result = await deps.layoutService.update(userId, layoutId, request.name, request.state)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, layoutToWire(result.value))
  })

  app.delete("/api/v1/layouts/:id", async (c) => {
    const layoutId = readPathId(c.req.param("id"))
    if (layoutId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.layoutService.remove(userId, layoutId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return new Response(null, { status: 204 })
  })

  // Share management is session-only, like layout deletion: an API
  // token that can read a layout must not be able to publish it to the
  // open web.
  app.post("/api/v1/layouts/:id/shares", async (c) => {
    const layoutId = readPathId(c.req.param("id"))
    if (layoutId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.shareService.create(userId, layoutId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: ShareLinkView = shareLinkToWire(deps, c, result.value.record, result.value.token)
    return jsonResponse(201, body)
  })

  app.get("/api/v1/layouts/:id/shares", async (c) => {
    const layoutId = readPathId(c.req.param("id"))
    if (layoutId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.shareService.list(userId, layoutId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, {
      data: result.value.map((record) => shareLinkToWire(deps, c, record)),
    })
  })

  app.delete("/api/v1/layouts/:id/shares/:shareId", async (c) => {
    const layoutId = readPathId(c.req.param("id"))
    const shareId = readPathId(c.req.param("shareId"))
    if (layoutId === undefined || shareId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.shareService.revoke(userId, layoutId, shareId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: ShareLinkView = shareLinkToWire(deps, c, result.value)
    return jsonResponse(200, body)
  })

  app.put("/api/v1/layouts/:id/share-snapshot", async (c) => {
    const layoutId = readPathId(c.req.param("id"))
    if (layoutId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const parsed = publishShareSnapshotRequestSchema.safeParse(
      await readJsonBody(c, MAX_SNAPSHOT_BODY_BYTES),
    )
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Snapshot",
        "The snapshot does not match the share snapshot contract.",
      )
    }
    const result = await deps.shareService.publish(userId, layoutId, parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, { publishedAt: result.value.publishedAt })
  })

  // The public share surface: the token is the whole credential, and
  // the responses are built from the published snapshot only, so no
  // layout state (and with it no script source) can appear here.
  app.get("/api/v1/shares/:token", async (c) => {
    const token = shareTokenSchema.safeParse(c.req.param("token"))
    if (!token.success) {
      throw shareNotFound()
    }
    const resolved = await deps.shareService.resolve(token.data)
    if (resolved === undefined) {
      throw shareNotFound()
    }
    const body: ShareView = resolved
    return jsonResponse(200, body)
  })

  app.get("/api/v1/shares/:token/candles", async (c) => {
    const token = shareTokenSchema.safeParse(c.req.param("token"))
    if (!token.success) {
      throw shareNotFound()
    }
    const panes = await deps.shareService.resolvePanes(token.data)
    if (panes === undefined) {
      throw shareNotFound()
    }
    const symbolId = readSymbolId(c)
    const sourceRaw = c.req.query("source")
    const timeframe = c.req.query("timeframe") ?? ""
    // A share token reads candles for its own layout's panes only:
    // the public route must not become an unauthenticated candle API
    // for arbitrary symbols.
    const pane = panes.find(
      (entry) =>
        entry.symbolId === symbolId &&
        entry.timeframe === timeframe &&
        (sourceRaw === undefined || entry.source === sourceRaw),
    )
    if (pane === undefined) {
      throw shareNotFound()
    }
    const limitRaw = Number(c.req.query("limit") ?? "500")
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500
    if (pane.source === "yahoo") {
      const result = await deps.candleStore.stockHistory(symbolId, timeframe, limit)
      if (!result.ok) {
        throw new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer.")
      }
      const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
      return jsonResponse(200, body)
    }
    const source = parseCandleSource(pane.source)
    if (source === undefined || source === "yahoo") {
      throw shareNotFound()
    }
    const result = await deps.candleStore.cryptoHistory(symbolId, timeframe, limit, source)
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The crypto data source did not answer.")
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
    return jsonResponse(200, body)
  })

  app.get("/api/v1/scripts", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const page = await deps.scriptService.list(userId, readPageRequest(c))
    const body: ScriptListResponse = pageToWire(page, scriptToWire)
    return jsonResponse(200, body)
  })

  app.post("/api/v1/scripts", async (c) => {
    const userId = await requireUserId(deps, c)
    const request = readSaveScriptRequest(await readJsonBody(c, MAX_SCRIPT_BODY_BYTES))
    const result = await deps.scriptService.create(userId, request.name, request.source)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(201, scriptToWire(result.value))
  })

  app.put("/api/v1/scripts/:id", async (c) => {
    const scriptId = readPathId(c.req.param("id"))
    if (scriptId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const request = readSaveScriptRequest(await readJsonBody(c, MAX_SCRIPT_BODY_BYTES))
    const result = await deps.scriptService.update(userId, scriptId, request.name, request.source)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, scriptToWire(result.value))
  })

  app.delete("/api/v1/scripts/:id", async (c) => {
    const scriptId = readPathId(c.req.param("id"))
    if (scriptId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.scriptService.remove(userId, scriptId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return new Response(null, { status: 204 })
  })

  // Grant management is the owner's alone, session-only: a grant is a
  // credential decision, so an API token cannot mint one either.
  app.post("/api/v1/scripts/:id/grants", async (c) => {
    const scriptId = readPathId(c.req.param("id"))
    if (scriptId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const parsed = createScriptGrantRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a grantee email and a level of usage or source.",
      )
    }
    const result = await deps.scriptGrantService.grant(
      userId,
      scriptId,
      parsed.data.granteeEmail,
      parsed.data.level,
    )
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: ScriptGrantView = result.value
    return jsonResponse(201, body)
  })

  app.get("/api/v1/scripts/:id/grants", async (c) => {
    const scriptId = readPathId(c.req.param("id"))
    if (scriptId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.scriptGrantService.list(userId, scriptId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, { data: result.value })
  })

  app.delete("/api/v1/scripts/:id/grants/:grantId", async (c) => {
    const scriptId = readPathId(c.req.param("id"))
    const grantId = readPathId(c.req.param("grantId"))
    if (scriptId === undefined || grantId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.scriptGrantService.revoke(userId, scriptId, grantId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: ScriptGrantView = result.value
    return jsonResponse(200, body)
  })

  // The one question every surface that could hand a script to an
  // account asks first; the answer never includes the source itself.
  app.get("/api/v1/scripts/:id/access", async (c) => {
    const scriptId = readPathId(c.req.param("id"))
    if (scriptId === undefined) {
      throw notFoundProblem(c)
    }
    const { userId } = await requireCaller(deps, c)
    const level = await deps.scriptGrantService.accessLevel(scriptId, userId)
    const body: ScriptAccessResponse = { level }
    return jsonResponse(200, body)
  })

  app.get("/api/v1/watchlist", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const page = await deps.watchlistService.list(userId, readPageRequest(c))
    const body: WatchlistResponse = pageToWire(page, watchlistItemToWire)
    return jsonResponse(200, body)
  })

  app.post("/api/v1/watchlist", async (c) => {
    const userId = await requireUserId(deps, c)
    const ref = addWatchlistItemRequestSchema.safeParse(await readJsonBody(c))
    if (!ref.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a valid symbolId and source.",
      )
    }
    const result = await deps.watchlistService.add(userId, ref.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(201, watchlistItemToWire(result.value))
  })

  app.delete("/api/v1/watchlist/:id", async (c) => {
    const watchlistId = readPathId(c.req.param("id"))
    if (watchlistId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.watchlistService.remove(userId, watchlistId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return new Response(null, { status: 204 })
  })

  app.get("/api/v1/alerts", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const page = await deps.alertService.list(userId, readPageRequest(c))
    const body: AlertListResponse = pageToWire(page, alertToWire)
    return jsonResponse(200, body)
  })

  app.post("/api/v1/alerts", async (c) => {
    const userId = await requireUserId(deps, c)
    const parsed = createAlertRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a valid symbolId, timeframe, condition and level.",
      )
    }
    if (!CRYPTO_TIMEFRAMES.includes(parsed.data.timeframe)) {
      throw new HttpProblem(
        400,
        "Invalid Timeframe",
        `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
      )
    }
    const result = await deps.alertService.create(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(201, alertToWire(result.value))
  })

  app.patch("/api/v1/alerts/:id", async (c) => {
    const alertId = readPathId(c.req.param("id"))
    if (alertId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const parsed = updateAlertRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with an active flag.")
    }
    const result = await deps.alertService.setActive(userId, alertId, parsed.data.active)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, alertToWire(result.value))
  })

  app.delete("/api/v1/alerts/:id", async (c) => {
    const alertId = readPathId(c.req.param("id"))
    if (alertId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.alertService.remove(userId, alertId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return new Response(null, { status: 204 })
  })

  app.get("/api/v1/alerts/:id/triggers", async (c) => {
    const alertId = readPathId(c.req.param("id"))
    if (alertId === undefined) {
      throw notFoundProblem(c)
    }
    const { userId } = await requireCaller(deps, c)
    const result = await deps.alertService.listTriggers(userId, alertId, readPageRequest(c))
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: AlertTriggerListResponse = pageToWire(result.value, alertTriggerToWire)
    return jsonResponse(200, body)
  })

  // Registered before /api/v1/script-alerts/:id so the literal segment
  // is not captured as an alert id.
  app.get("/api/v1/script-alerts/conditions", async (c) => {
    const userId = await requireUserId(deps, c)
    const scriptId = readPathId(c.req.query("scriptId"))
    const symbolId = c.req.query("symbolId") ?? ""
    const timeframe = c.req.query("timeframe") ?? ""
    if (scriptId === undefined || !SYMBOL_ID_PATTERN.test(symbolId)) {
      throw new HttpProblem(
        400,
        "Invalid Query",
        "Expected a numeric scriptId and a valid symbolId query parameter.",
      )
    }
    if (!CRYPTO_TIMEFRAMES.includes(timeframe)) {
      throw new HttpProblem(
        400,
        "Invalid Timeframe",
        `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
      )
    }
    const result = await deps.scriptAlertService.enumerateConditions(
      userId,
      scriptId,
      symbolId,
      timeframe,
    )
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: ScriptAlertConditionsResponse = { conditions: result.value }
    return jsonResponse(200, body)
  })

  app.get("/api/v1/script-alerts", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const page = await deps.scriptAlertService.list(userId, readPageRequest(c))
    const body: ScriptAlertListResponse = pageToWire(page, scriptAlertToWire)
    return jsonResponse(200, body)
  })

  app.post("/api/v1/script-alerts", async (c) => {
    const userId = await requireUserId(deps, c)
    const parsed = createScriptAlertRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a valid scriptId, symbolId, timeframe and conditionTitle.",
      )
    }
    if (!CRYPTO_TIMEFRAMES.includes(parsed.data.timeframe)) {
      throw new HttpProblem(
        400,
        "Invalid Timeframe",
        `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
      )
    }
    const result = await deps.scriptAlertService.create(userId, {
      scriptId: Number(parsed.data.scriptId),
      symbolId: parsed.data.symbolId,
      timeframe: parsed.data.timeframe,
      conditionTitle: parsed.data.conditionTitle,
    })
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(201, scriptAlertToWire(result.value))
  })

  app.patch("/api/v1/script-alerts/:id", async (c) => {
    const alertId = readPathId(c.req.param("id"))
    if (alertId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const parsed = updateAlertRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with an active flag.")
    }
    const result = await deps.scriptAlertService.setActive(userId, alertId, parsed.data.active)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, scriptAlertToWire(result.value))
  })

  app.delete("/api/v1/script-alerts/:id", async (c) => {
    const alertId = readPathId(c.req.param("id"))
    if (alertId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.scriptAlertService.remove(userId, alertId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return new Response(null, { status: 204 })
  })

  app.get("/api/v1/script-alerts/:id/triggers", async (c) => {
    const alertId = readPathId(c.req.param("id"))
    if (alertId === undefined) {
      throw notFoundProblem(c)
    }
    const { userId } = await requireCaller(deps, c)
    const result = await deps.scriptAlertService.listTriggers(userId, alertId, readPageRequest(c))
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: ScriptAlertTriggerListResponse = pageToWire(result.value, scriptAlertTriggerToWire)
    return jsonResponse(200, body)
  })

  // Token management is session-only: an API token can use the routes
  // below, but it can never mint or revoke credentials.
  app.post("/api/v1/api-tokens", async (c) => {
    const userId = await requireUserId(deps, c)
    const parsed = createApiTokenRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with a token name.")
    }
    const result = await deps.apiTokenService.create(userId, parsed.data.name)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: CreateApiTokenResponse = result.value
    return jsonResponse(201, body)
  })

  app.get("/api/v1/api-tokens", async (c) => {
    const userId = await requireUserId(deps, c)
    const body: readonly ApiTokenView[] = await deps.apiTokenService.list(userId)
    return jsonResponse(200, body)
  })

  app.delete("/api/v1/api-tokens/:id", async (c) => {
    const tokenId = readPathId(c.req.param("id"))
    if (tokenId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.apiTokenService.revoke(userId, tokenId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return new Response(null, { status: 204 })
  })

  app.post("/api/v1/results", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const parsed = pushResultRequestSchema.safeParse(await readJsonBody(c, MAX_RESULT_BODY_BYTES))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Result Package",
        "The package does not match the result contract (fidelityLabel and fillModel are required).",
      )
    }
    const result = await deps.resultService.create(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: ResultDetailView = result.value
    return jsonResponse(201, body)
  })

  app.get("/api/v1/results", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const page = await deps.resultService.list(userId, readPageRequest(c))
    return jsonResponse(
      200,
      pageToWire(page, (item: ResultSummaryView) => item),
    )
  })

  app.get("/api/v1/results/:id", async (c) => {
    const resultId = readPathId(c.req.param("id"))
    if (resultId === undefined) {
      throw notFoundProblem(c)
    }
    const { userId } = await requireCaller(deps, c)
    const result = await deps.resultService.get(userId, resultId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: ResultDetailView = result.value
    return jsonResponse(200, body)
  })

  // Deleting a result is a UI act: the MCP credential that wrote it
  // cannot remove it, so a compromised token cannot erase evidence.
  app.delete("/api/v1/results/:id", async (c) => {
    const resultId = readPathId(c.req.param("id"))
    if (resultId === undefined) {
      throw notFoundProblem(c)
    }
    const userId = await requireUserId(deps, c)
    const result = await deps.resultService.remove(userId, resultId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return new Response(null, { status: 204 })
  })

  app.post("/api/v1/series-plots", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const parsed = pushSeriesRequestSchema.safeParse(await readJsonBody(c, MAX_SERIES_BODY_BYTES))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Series Plot",
        "The plot does not match the series contract.",
      )
    }
    const result = await deps.seriesPlotService.create(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: SeriesPlotView = result.value
    return jsonResponse(201, body)
  })

  app.get("/api/v1/series-plots", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const resultIdRaw = c.req.query("resultId")
    let resultId: number | undefined
    if (resultIdRaw !== undefined && resultIdRaw !== "") {
      const parsedId = Number(resultIdRaw)
      if (!Number.isInteger(parsedId) || parsedId < 1) {
        throw new HttpProblem(400, "Invalid Result Id", "Query parameter resultId is invalid.")
      }
      resultId = parsedId
    }
    const page = await deps.seriesPlotService.list(userId, readPageRequest(c), resultId)
    return jsonResponse(
      200,
      pageToWire(page, (item: SeriesPlotView) => item),
    )
  })

  app.get("/api/v1/series-plots/:id", async (c) => {
    const plotId = readPathId(c.req.param("id"))
    if (plotId === undefined) {
      throw notFoundProblem(c)
    }
    const { userId } = await requireCaller(deps, c)
    const result = await deps.seriesPlotService.get(userId, plotId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: SeriesPlotView = result.value
    return jsonResponse(200, body)
  })

  app.post("/api/v1/mcp/open-chart", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const parsed = openChartRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Chart Intent",
        "Expected a JSON object with a valid symbolId, source and timeframe.",
      )
    }
    const result = await deps.pendingViewService.set(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: PendingViewView = result.value
    return jsonResponse(201, body)
  })

  app.get("/api/v1/pending-view", async (c) => {
    const userId = await requireUserId(deps, c)
    const view = await deps.pendingViewService.latest(userId)
    return jsonResponse(200, view ?? null)
  })

  app.post("/api/v1/pending-view/consume", async (c) => {
    const userId = await requireUserId(deps, c)
    const parsed = consumePendingViewRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with the view id.")
    }
    const viewId = Number(parsed.data.id)
    if (!Number.isInteger(viewId) || viewId < 1) {
      throw new HttpProblem(400, "Invalid Body", "The view id is not a valid id.")
    }
    const result = await deps.pendingViewService.consume(userId, viewId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, { consumed: true })
  })

  app.post("/api/v1/mcp/drawings", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const parsed = addDrawingRequestSchema.safeParse(await readJsonBody(c, MAX_DRAWINGS_BODY_BYTES))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Drawing",
        "The drawing does not match the drawing contract.",
      )
    }
    const request: AddDrawingRequest = parsed.data
    const layoutId = Number(request.layoutId)
    if (!Number.isInteger(layoutId) || layoutId < 1) {
      throw new HttpProblem(400, "Invalid Layout Id", "layoutId must be the id of a layout.")
    }
    const current = await deps.drawingService.get(userId, layoutId)
    if (!current.ok) {
      return problemResponse(c, current.error.toProblem(c.req.path))
    }
    if (current.value.drawings.some((drawing) => drawing.id === request.drawing.id)) {
      throw new HttpProblem(409, "Drawing Exists", "A drawing with this id already exists.")
    }
    if (current.value.drawings.length >= MAX_DRAWINGS_PER_LAYOUT) {
      throw new HttpProblem(
        409,
        "Drawing Limit Reached",
        "The layout already holds the maximum number of drawings.",
      )
    }
    const replaced = await deps.drawingService.replace(userId, layoutId, {
      drawings: [...current.value.drawings, request.drawing],
    })
    if (!replaced.ok) {
      return problemResponse(c, replaced.error.toProblem(c.req.path))
    }
    const body: DrawingsResponse = drawingsToWire(replaced.value)
    return jsonResponse(201, body)
  })

  app.post("/api/v1/mcp/watchlist", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const ref = addWatchlistItemRequestSchema.safeParse(await readJsonBody(c))
    if (!ref.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a valid symbolId and source.",
      )
    }
    const result = await deps.watchlistService.add(userId, ref.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(201, watchlistItemToWire(result.value))
  })

  app.post("/api/v1/mcp/scripts", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const request = readSaveScriptRequest(await readJsonBody(c, MAX_SCRIPT_BODY_BYTES))
    const result = await deps.scriptService.create(userId, request.name, request.source)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(201, scriptToWire(result.value))
  })

  // Script deletion is routed here, unlike result and layout deletion:
  // a library script is replaceable working material, and the library
  // never overwrites on save, so a dead entry could otherwise only be
  // cleaned up in the UI. Layouts referencing the script keep their own
  // stored study state; removing the library row does not cascade.
  app.delete("/api/v1/mcp/scripts/:id", async (c) => {
    const scriptId = readPathId(c.req.param("id"))
    if (scriptId === undefined) {
      throw notFoundProblem(c)
    }
    const { userId } = await requireCaller(deps, c)
    const result = await deps.scriptService.remove(userId, scriptId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return new Response(null, { status: 204 })
  })

  // Layout management: the MCP surface may create layouts and edit
  // their panes and studies, always through the layout persistence the
  // UI uses. Deleting a layout is not routed here at all -- the only
  // DELETE /api/v1/layouts/:id above is session-only.
  app.post("/api/v1/mcp/layouts", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const parsed = createMcpLayoutRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Layout Request",
        "Expected a JSON object with a name and 1 to 4 panes (symbolId, source, timeframe, optional chartType).",
      )
    }
    const result = await deps.layoutManagementService.createLayout(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: McpLayoutDetailView = result.value
    return jsonResponse(201, body)
  })

  app.get("/api/v1/mcp/layouts", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const page = await deps.layoutManagementService.listLayouts(userId, readPageRequest(c))
    return jsonResponse(
      200,
      pageToWire(page, (item: McpLayoutSummaryView) => item),
    )
  })

  app.get("/api/v1/mcp/layouts/:id", async (c) => {
    const layoutId = readPathId(c.req.param("id"))
    if (layoutId === undefined) {
      throw notFoundProblem(c)
    }
    const { userId } = await requireCaller(deps, c)
    const result = await deps.layoutManagementService.getLayout(userId, layoutId)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: McpLayoutDetailView = result.value
    return jsonResponse(200, body)
  })

  app.post("/api/v1/mcp/layout-studies", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const parsed = addIndicatorRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Indicator Request",
        "Expected layoutId, paneIndex, exactly one of scriptId or scriptName, and optional input overrides.",
      )
    }
    const result = await deps.layoutManagementService.addIndicator(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: McpLayoutDetailView = result.value
    return jsonResponse(200, body)
  })

  app.post("/api/v1/mcp/layout-studies/remove", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const parsed = removeIndicatorRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Indicator Request",
        "Expected a JSON object with layoutId and studyId.",
      )
    }
    const result = await deps.layoutManagementService.removeIndicator(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: McpLayoutDetailView = result.value
    return jsonResponse(200, body)
  })

  app.post("/api/v1/mcp/layout-pane-symbol", async (c) => {
    const { userId } = await requireCaller(deps, c)
    const parsed = setPaneSymbolRequestSchema.safeParse(await readJsonBody(c))
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Pane Request",
        "Expected layoutId, paneIndex and a valid symbolId, source and timeframe.",
      )
    }
    const result = await deps.layoutManagementService.setPaneSymbol(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    const body: McpLayoutDetailView = result.value
    return jsonResponse(200, body)
  })

  return app
}

async function handleStreamUpgrade(
  deps: ApiDependencies,
  streamServer: WebSocketServer,
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost")
  if (url.pathname !== "/api/v1/stream") {
    socket.destroy()
    return
  }
  // The stream relays public market data, so a guest upgrades
  // without a token; a token that is present must still verify --
  // an invalid one is a broken client, not a guest.
  const token = url.searchParams.get("token")
  try {
    if (token !== null && token !== "") {
      const verified = await verifyAccessToken(deps.jwtSecret, token)
      if (!verified.ok) {
        socket.destroy()
        return
      }
    }
    streamServer.handleUpgrade(req, socket, head, (ws) => {
      ws.on("message", (data) => {
        try {
          const message = parseStreamClientMessage(JSON.parse(data.toString()) as unknown)
          if (!message) {
            return
          }
          if (message.type === "subscribe") {
            deps.liveStream.subscribe(ws, message.symbolId, message.timeframe, message.source)
          } else if (message.type === "unsubscribe") {
            deps.liveStream.unsubscribe(ws, message.symbolId, message.timeframe, message.source)
          }
        } catch {
          // A malformed frame is ignored; the socket stays usable.
        }
      })
    })
  } catch {
    socket.destroy()
  }
}

export function createApiServer(deps: ApiDependencies): Server {
  const app = createApp(deps)
  const server = createServer(getRequestListener(app.fetch))

  const streamServer = new WebSocketServer({ noServer: true })
  server.on("upgrade", (req, socket, head) => {
    void handleStreamUpgrade(deps, streamServer, req, socket, head)
  })

  return server
}
