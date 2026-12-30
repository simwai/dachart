import { err, ok } from "super-result"

import { notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "delete",
  path: "/api/v1/layouts/:id",
  auth: "user",
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.layoutService.remove(userId, layoutId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  },
} satisfies RouteDefinition
