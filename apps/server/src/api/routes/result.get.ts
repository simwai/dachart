import { err, ok } from "super-result"

import { type ResultDetailView } from "@dachart/shared/result-detail-view.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "get",
  path: "/api/v1/results/:id",
  auth: "caller",
  handler: async (ctx, route) => {
    const resultId = route.pathId("id")
    if (resultId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const result = await ctx.deps.resultService.get(userId, resultId)
    if (!result.ok) {
      return result
    }
    const body: ResultDetailView = result.value
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
