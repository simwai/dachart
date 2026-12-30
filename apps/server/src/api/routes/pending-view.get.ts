import { ok } from "super-result"

import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "get",
  path: "/api/v1/pending-view",
  auth: "user",
  handler: async (ctx, route) => {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const view = await ctx.deps.pendingViewService.latest(userId)
    return ok(jsonResponse(200, view ?? null))
  },
} satisfies RouteDefinition
