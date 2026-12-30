import { ok } from "super-result"

import { HttpProblem } from "../../http-problem.js"
import { readRefreshCookie, withClearedRefreshCookie, withRefreshCookie } from "../auth-guards.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { authToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/auth/refresh",
  auth: "public",
  handler: async (ctx, route) => {
    const c = route.context
    const refreshToken = readRefreshCookie(c)
    if (refreshToken === undefined) {
      return ok(
        withClearedRefreshCookie(
          problemResponse(
            c,
            new HttpProblem(
              401,
              "Invalid Refresh Token",
              "The refresh session is not valid.",
            ).toProblem(c.req.path),
          ),
        ),
      )
    }
    const result = await ctx.deps.authService.refreshSession(refreshToken)
    if (!result.ok) {
      // A rejected cookie is dead weight; clearing it stops the client
      // from retrying the same token on every boot.
      return ok(withClearedRefreshCookie(problemResponse(c, result.error.toProblem(c.req.path))))
    }
    return ok(
      withRefreshCookie(
        jsonResponse(200, authToWire(result.value.auth)),
        result.value.refreshToken,
      ),
    )
  },
} satisfies RouteDefinition
