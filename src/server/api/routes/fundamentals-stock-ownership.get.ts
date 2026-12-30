import type { StockOwnershipResponse } from "../../../shared/api-types.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse } from "../http-problem.js"
import { readSymbolId } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"

// Insider and institutional data are the same class of public
// upstream data as the fundamentals block, so this route answers
// guests as well.
export default {
  method: "get",
  path: "/api/v1/fundamentals/stock-ownership",
  auth: "public",
  handler: async (ctx, route) => {
    const c = route.context
    await route.optionalUserId()
    const symbolId = readSymbolId(c)
    const result = await ctx.deps.stockOwnershipService.ownership(symbolId)
    if (!result.ok) {
      throw new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer.")
    }
    const body: StockOwnershipResponse = result.value
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
