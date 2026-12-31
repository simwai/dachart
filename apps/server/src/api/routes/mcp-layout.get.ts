import { err, ok } from "super-result"

import { type McpLayoutDetailView } from "@dachart/shared/mcp-layout-detail-view.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "get",
  path: "/api/v1/mcp/layouts/:id",
  auth: "caller",
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const result = await ctx.deps.layoutManagementService.getLayout(userId, layoutId)
    if (!result.ok) {
      return result
    }
    const body: McpLayoutDetailView = result.value
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
