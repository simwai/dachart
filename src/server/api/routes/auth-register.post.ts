import { withRefreshCookie } from "../auth-guards.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import { readAuthRequest } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"
import { authToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/auth/register",
  auth: "public",
  handler: async (ctx, route) => {
    const credentials = readAuthRequest(await route.jsonBody())
    const result = await ctx.deps.authService.register(credentials.email, credentials.password)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return withRefreshCookie(
      jsonResponse(201, authToWire(result.value.auth)),
      result.value.refreshToken,
    )
  },
} satisfies RouteDefinition
