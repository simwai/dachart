import { err, ok } from "super-result"

import { STOCK_TIMEFRAMES } from "@dachart/shared/candle-helpers.js"
import { type CandleSeriesResponse } from "@dachart/shared/candle-series-response.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { readSymbolId } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "get",
  path: "/api/v1/candles/stock",
  auth: "public",
  handler: async (ctx, route) => {
    const c = route.context
    const guestResult = await route.optionalUserId()
    if (!guestResult.ok) {
      return guestResult
    }
    const symbolIdResult = readSymbolId(c)
    if (!symbolIdResult.ok) {
      return symbolIdResult
    }
    const symbolId = symbolIdResult.value
    const timeframe = c.req.query("timeframe") ?? "1d"
    if (!STOCK_TIMEFRAMES.includes(timeframe)) {
      return err(
        new HttpProblem(
          400,
          "Invalid Timeframe",
          `timeframe must be one of ${STOCK_TIMEFRAMES.join(", ")} for stock symbols.`,
        ),
      )
    }
    const limitRaw = Number(c.req.query("limit") ?? "500")
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500
    const endRaw = c.req.query("end")
    let endMs: number | undefined
    if (endRaw !== undefined) {
      const parsedEnd = Number(endRaw)
      if (!Number.isInteger(parsedEnd) || parsedEnd <= 0) {
        return err(
          new HttpProblem(400, "Invalid End", "Query parameter end must be epoch milliseconds."),
        )
      }
      endMs = parsedEnd
    }
    const result =
      endMs === undefined
        ? await ctx.deps.candleStore.stockHistory(symbolId, timeframe, limit)
        : await ctx.deps.candleStore.stockHistoryBefore(symbolId, timeframe, limit, endMs)
    if (!result.ok) {
      return err(
        new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer."),
      )
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
