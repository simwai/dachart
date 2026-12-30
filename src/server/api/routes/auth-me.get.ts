import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { userToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/auth/me",
  auth: "user",
  handler: async (ctx, route) => {
    const userId = await route.userId()
    const result = await ctx.deps.authService.me(userId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(200, userToWire(result.value))
  },
} satisfies RouteDefinition
