import { ok } from "super-result"

import { type McpLayoutSummaryView } from "@dachart/shared/mcp-layout-summary-view.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/mcp/layouts",
  auth: "caller",
  handler: async (ctx, route) => {
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const servicePage = await ctx.deps.layoutManagementService.listLayouts(userId, page)
    return ok(
      jsonResponse(
        200,
        pageToWire(servicePage, (item: McpLayoutSummaryView) => item),
      ),
    )
  },
} satisfies RouteDefinition
