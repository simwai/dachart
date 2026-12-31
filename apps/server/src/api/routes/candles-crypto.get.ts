import { err, ok } from "super-result"

import { CRYPTO_TIMEFRAMES } from "@dachart/shared/candle-helpers.js"
import { type CandleSeriesResponse } from "@dachart/shared/candle-series-response.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { readCryptoSource, readSymbolId } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"

// Market data is public upstream data (exchange and Yahoo feeds)
// and carries nothing user-bound, so these routes answer guests as
// well: a present token must verify, an absent one just means the
// caller charts without an account.
export default {
  method: "get",
  path: "/api/v1/candles/crypto",
  auth: "public",
  handler: async (ctx, route) => {
    const c = route.context
    const guest = await route.optionalUserId()
    if (!guest.ok) {
      return guest
    }
    const symbolIdResult = readSymbolId(c)
    if (!symbolIdResult.ok) {
      return symbolIdResult
    }
    const symbolId = symbolIdResult.value
    const timeframe = c.req.query("timeframe") ?? "1h"
    if (!CRYPTO_TIMEFRAMES.includes(timeframe)) {
      return err(
        new HttpProblem(
          400,
          "Invalid Timeframe",
          `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
        ),
      )
    }
    const limitRaw = Number(c.req.query("limit") ?? "500")
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500
    const sourceResult = readCryptoSource(c)
    if (!sourceResult.ok) {
      return sourceResult
    }
    const source = sourceResult.value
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
        ? await ctx.deps.candleStore.cryptoHistory(symbolId, timeframe, limit, source)
        : await ctx.deps.candleStore.cryptoHistoryBefore(symbolId, timeframe, limit, endMs, source)
    if (!result.ok) {
      return err(
        new HttpProblem(502, "Upstream Unavailable", "The crypto data source did not answer."),
      )
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
