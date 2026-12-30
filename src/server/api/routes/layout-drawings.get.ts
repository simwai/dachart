import type { DrawingsResponse } from "../../../shared/api-types.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { drawingsToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/layouts/:id/drawings",
  auth: "caller",
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      throw notFoundProblem(route.context)
    }
    const { userId } = await route.caller()
    const result = await ctx.deps.drawingService.get(userId, layoutId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: DrawingsResponse = drawingsToWire(result.value)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
