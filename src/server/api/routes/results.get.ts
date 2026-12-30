import type { ResultSummaryView } from "../../../shared/results.js"
import { jsonResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/results",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const page = await ctx.deps.resultService.list(userId, route.page())
    return jsonResponse(
      200,
      pageToWire(page, (item: ResultSummaryView) => item),
    )
  },
} satisfies RouteDefinition
