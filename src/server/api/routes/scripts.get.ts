import type { ScriptListResponse } from "../../../shared/api-types.js"
import { jsonResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { pageToWire, scriptToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/scripts",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const page = await ctx.deps.scriptService.list(userId, route.page())
    const body: ScriptListResponse = pageToWire(page, scriptToWire)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
