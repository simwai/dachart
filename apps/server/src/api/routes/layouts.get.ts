import { ok } from "super-result"

import type { LayoutListResponse } from "@dachart/shared/api-types.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { layoutToWire, pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/layouts",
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
    const servicePage = await ctx.deps.layoutService.list(userId, page)
    const body: LayoutListResponse = pageToWire(servicePage, layoutToWire)
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
