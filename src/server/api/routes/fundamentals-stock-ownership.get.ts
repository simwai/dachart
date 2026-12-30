import { err, ok } from "super-result"

import { type StockOwnershipResponse } from "../../../shared/stock-ownership-response.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { readSymbolId } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"

// Insider and institutional data are the same class of public
// upstream data as the fundamentals block, so this route answers
// guests as well.
export default {
  method: "get",
  path: "/api/v1/fundamentals/stock-ownership",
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
    const result = await ctx.deps.stockOwnershipService.ownership(symbolId)
    if (!result.ok) {
      return err(
        new HttpProblem(502, "Upstream Unavailable", "The stock data source did not answer."),
      )
    }
    const body: StockOwnershipResponse = result.value
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
