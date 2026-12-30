import type { ScriptAlertListResponse } from "../../../shared/api-types.js"
import { jsonResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { pageToWire, scriptAlertToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/script-alerts",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const page = await ctx.deps.scriptAlertService.list(userId, route.page())
    const body: ScriptAlertListResponse = pageToWire(page, scriptAlertToWire)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
