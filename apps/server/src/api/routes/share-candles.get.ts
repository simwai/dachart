import { err, ok } from "super-result"

import { parseCandleSource } from "@dachart/shared/candle-helpers.js"
import { type CandleSeriesResponse } from "@dachart/shared/candle-series-response.js"
import { shareTokenSchema } from "@dachart/shared/share.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { readSymbolId } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"
import { shareNotFound } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/shares/:token/candles",
  auth: "public",
  handler: async (ctx, route) => {
    const c = route.context
    const token = shareTokenSchema.safeParse(c.req.param("token"))
    if (!token.success) {
      return err(shareNotFound())
    }
    const panes = await ctx.deps.shareService.resolvePanes(token.data)
    if (panes === undefined) {
      return err(shareNotFound())
    }
    const symbolIdResult = readSymbolId(c)
    if (!symbolIdResult.ok) {
      return symbolIdResult
    }
    const symbolId = symbolIdResult.value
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
      return err(shareNotFound())
    }
    const limitRaw = Number(c.req.query("limit") ?? "500")
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500
    if (pane.source === "yahoo") {
      const result = await ctx.deps.candleStore.stockHistory(symbolId, timeframe, limit)
      if (!result.ok) {
        return err(
          new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer."),
        )
      }
      const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
      return ok(jsonResponse(200, body))
    }
    const source = parseCandleSource(pane.source)
    if (source === undefined || source === "yahoo") {
      return err(shareNotFound())
    }
    const result = await ctx.deps.candleStore.cryptoHistory(symbolId, timeframe, limit, source)
    if (!result.ok) {
      return err(
        new HttpProblem(502, "Upstream Unavailable", "The crypto data source did not answer."),
      )
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
