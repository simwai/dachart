import type { ResultDetailView } from "../../../shared/results.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "get",
  path: "/api/v1/results/:id",
  auth: "caller",
  handler: async (ctx, route) => {
    const resultId = route.pathId("id")
    if (resultId === undefined) {
      throw notFoundProblem(route.context)
    }
    const { userId } = await route.caller()
    const result = await ctx.deps.resultService.get(userId, resultId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: ResultDetailView = result.value
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
