import { ok } from "super-result"

import { readRefreshCookie, withClearedRefreshCookie } from "../auth-guards.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "post",
  path: "/api/v1/auth/logout",
  auth: "public",
  handler: async (ctx, route) => {
    const refreshToken = readRefreshCookie(route.context)
    if (refreshToken !== undefined) {
      await ctx.deps.authService.revokeSession(refreshToken)
    }
    return ok(withClearedRefreshCookie(new Response(null, { status: 204 })))
  },
} satisfies RouteDefinition
