import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "get",
  path: "/api/v1/scripts/:id/grants",
  auth: "user",
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    if (scriptId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const result = await ctx.deps.scriptGrantService.list(userId, scriptId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(200, { data: result.value })
  },
} satisfies RouteDefinition
