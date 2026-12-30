import type { AlertTriggerListResponse } from "../../../shared/api-types.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { alertTriggerToWire, pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/alerts/:id/triggers",
  auth: "caller",
  handler: async (ctx, route) => {
    const alertId = route.pathId("id")
    if (alertId === undefined) {
      throw notFoundProblem(route.context)
    }
    const { userId } = await route.caller()
    const result = await ctx.deps.alertService.listTriggers(userId, alertId, route.page())
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: AlertTriggerListResponse = pageToWire(result.value, alertTriggerToWire)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
