import { err, ok } from "super-result"

import { notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "delete",
  path: "/api/v1/scripts/:id",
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
    const result = await ctx.deps.scriptService.remove(userId, scriptId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  },
} satisfies RouteDefinition
