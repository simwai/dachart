import { notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "delete",
  path: "/api/v1/scripts/:id",
  auth: "user",
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    if (scriptId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const result = await ctx.deps.scriptService.remove(userId, scriptId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return new Response(null, { status: 204 })
  },
} satisfies RouteDefinition
