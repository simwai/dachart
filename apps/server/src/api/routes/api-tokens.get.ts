import { ok } from "super-result"

import { type ApiTokenView } from "@dachart/shared/api-token-view.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "get",
  path: "/api/v1/api-tokens",
  auth: "user",
  handler: async (ctx, route) => {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const body: readonly ApiTokenView[] = await ctx.deps.apiTokenService.list(userId)
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
