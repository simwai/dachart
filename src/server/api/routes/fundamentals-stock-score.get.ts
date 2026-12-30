import type { StockScoreResponse } from "../../../shared/api-types.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse } from "../http-problem.js"
import { readSymbolId } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"

// The score is computed from the same class of public upstream
// data as the fundamentals block, so it answers guests as well.
export default {
  method: "get",
  path: "/api/v1/fundamentals/stock-score",
  auth: "public",
  handler: async (ctx, route) => {
    const c = route.context
    await route.optionalUserId()
    const symbolId = readSymbolId(c)
    const result = await ctx.deps.stockScoreService.score(symbolId)
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer.")
    }
    const body: StockScoreResponse = result.value
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
