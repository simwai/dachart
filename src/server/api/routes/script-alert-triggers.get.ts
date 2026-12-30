import type { ScriptAlertTriggerListResponse } from "../../../shared/api-types.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { pageToWire, scriptAlertTriggerToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/script-alerts/:id/triggers",
  auth: "caller",
  handler: async (ctx, route) => {
    const alertId = route.pathId("id")
    if (alertId === undefined) {
      throw notFoundProblem(route.context)
    }
    const { userId } = await route.caller()
    const result = await ctx.deps.scriptAlertService.listTriggers(userId, alertId, route.page())
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: ScriptAlertTriggerListResponse = pageToWire(result.value, scriptAlertTriggerToWire)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
