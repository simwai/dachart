import { err, ok } from "super-result"

import { type StockScoreResponse } from "@dachart/shared/stock-score-response.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { readSymbolId } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"

// The score is computed from the same class of public upstream
// data as the fundamentals block, so it answers guests as well.
export default {
  method: "get",
  path: "/api/v1/fundamentals/stock-score",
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
    const result = await ctx.deps.stockScoreService.score(symbolId)
    if (!result.ok) {
      return err(
        new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer."),
      )
    }
    const body: StockScoreResponse = result.value
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
