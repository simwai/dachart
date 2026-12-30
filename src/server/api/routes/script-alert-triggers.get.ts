import { err, ok } from "super-result"

import type { ScriptAlertTriggerListResponse } from "../../../shared/api-types.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { pageToWire, scriptAlertTriggerToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/script-alerts/:id/triggers",
  auth: "caller",
  handler: async (ctx, route) => {
    const alertId = route.pathId("id")
    if (alertId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const result = await ctx.deps.scriptAlertService.listTriggers(userId, alertId, page)
    if (!result.ok) {
      return result
    }
    const body: ScriptAlertTriggerListResponse = pageToWire(result.value, scriptAlertTriggerToWire)
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
