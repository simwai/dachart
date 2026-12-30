import { ok } from "super-result"

import type { ScriptListResponse } from "@dachart/shared/api-types.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { pageToWire, scriptToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/scripts",
  auth: "caller",
  handler: async (ctx, route) => {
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
    const listPage = await ctx.deps.scriptService.list(userId, page)
    const body: ScriptListResponse = pageToWire(listPage, scriptToWire)
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
