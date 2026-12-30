import { err, ok } from "super-result"

import { type StockFundamentalsResponse } from "../../../shared/stock-fundamentals-response.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { readSymbolId } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"

// Fundamentals are the same class of public upstream data as the
// stock candles, so this route answers guests as well.
export default {
  method: "get",
  path: "/api/v1/fundamentals/stock",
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
    const result = await ctx.deps.stockFundamentalsService.fundamentals(symbolId)
    if (!result.ok) {
      return err(
        new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer."),
      )
    }
    const body: StockFundamentalsResponse = result.value
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
