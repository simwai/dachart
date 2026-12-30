import type { McpLayoutSummaryView } from "../../../shared/results.js"
import { jsonResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/mcp/layouts",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const page = await ctx.deps.layoutManagementService.listLayouts(userId, route.page())
    return jsonResponse(
      200,
      pageToWire(page, (item: McpLayoutSummaryView) => item),
    )
  },
} satisfies RouteDefinition
