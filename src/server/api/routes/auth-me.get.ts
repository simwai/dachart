import { ok } from "super-result"

import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { userToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/auth/me",
  auth: "user",
  handler: async (ctx, route) => {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.authService.me(userId)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, userToWire(result.value)))
  },
} satisfies RouteDefinition
