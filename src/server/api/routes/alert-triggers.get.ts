import { err, ok } from "super-result"

import type { AlertTriggerListResponse } from "../../../shared/api-types.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { alertTriggerToWire, pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/alerts/:id/triggers",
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
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const result = await ctx.deps.alertService.listTriggers(caller.userId, alertId, page)
    if (!result.ok) {
      return result
    }
    const body: AlertTriggerListResponse = pageToWire(result.value, alertTriggerToWire)
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
