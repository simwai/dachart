import type { ApiTokenView } from "../../../shared/results.js"
import { jsonResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "get",
  path: "/api/v1/api-tokens",
  auth: "user",
  handler: async (ctx, route) => {
    const userId = await route.userId()
    const body: readonly ApiTokenView[] = await ctx.deps.apiTokenService.list(userId)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
