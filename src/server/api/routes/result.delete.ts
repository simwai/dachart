import { notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

// Deleting a result is a UI act: the MCP credential that wrote it
// cannot remove it, so a compromised token cannot erase evidence.
export default {
  method: "delete",
  path: "/api/v1/results/:id",
  auth: "user",
  handler: async (ctx, route) => {
    const resultId = route.pathId("id")
    if (resultId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const result = await ctx.deps.resultService.remove(userId, resultId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return new Response(null, { status: 204 })
  },
} satisfies RouteDefinition
