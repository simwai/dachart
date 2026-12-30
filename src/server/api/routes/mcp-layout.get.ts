import type { McpLayoutDetailView } from "../../../shared/results.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "get",
  path: "/api/v1/mcp/layouts/:id",
  auth: "caller",
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      throw notFoundProblem(route.context)
    }
    const { userId } = await route.caller()
    const result = await ctx.deps.layoutManagementService.getLayout(userId, layoutId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: McpLayoutDetailView = result.value
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
