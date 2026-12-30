import type { AlertListResponse } from "../../../shared/api-types.js"
import { jsonResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { alertToWire, pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/alerts",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const page = await ctx.deps.alertService.list(userId, route.page())
    const body: AlertListResponse = pageToWire(page, alertToWire)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
