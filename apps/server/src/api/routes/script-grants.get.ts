import { err, ok } from "super-result"

import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "get",
  path: "/api/v1/scripts/:id/grants",
  auth: "user",
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    if (scriptId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.scriptGrantService.list(userId, scriptId)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, { data: result.value }))
  },
} satisfies RouteDefinition
