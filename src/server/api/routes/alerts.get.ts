import { ok } from "super-result"

import type { AlertListResponse } from "../../../shared/api-types.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { alertToWire, pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/alerts",
  auth: "caller",
  handler: async (ctx, route) => {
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
    const listPage = await ctx.deps.alertService.list(caller.userId, page)
    const body: AlertListResponse = pageToWire(listPage, alertToWire)
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
