import { ok } from "super-result"

import { withRefreshCookie } from "../auth-guards.js"
import { jsonResponse } from "../http-problem.js"
import { readAuthRequest } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"
import { authToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/auth/register",
  auth: "public",
  handler: async (ctx, route) => {
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const credentialsResult = readAuthRequest(body)
    if (!credentialsResult.ok) {
      return credentialsResult
    }
    const credentials = credentialsResult.value
    const result = await ctx.deps.authService.register(credentials.email, credentials.password)
    if (!result.ok) {
      return result
    }
    return ok(
      withRefreshCookie(
        jsonResponse(201, authToWire(result.value.auth)),
        result.value.refreshToken,
      ),
    )
  },
} satisfies RouteDefinition
