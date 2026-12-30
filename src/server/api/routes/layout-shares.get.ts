import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { shareLinkToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/layouts/:id/shares",
  auth: "user",
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const result = await ctx.deps.shareService.list(userId, layoutId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(200, {
      data: result.value.map((record) => shareLinkToWire(ctx.deps, route.context, record)),
    })
  },
} satisfies RouteDefinition
