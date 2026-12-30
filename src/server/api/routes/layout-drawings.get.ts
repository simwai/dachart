import { err, ok } from "super-result"

import { type DrawingsResponse } from "../../../shared/drawings-response.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { drawingsToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/layouts/:id/drawings",
  auth: "caller",
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const result = await ctx.deps.drawingService.get(caller.userId, layoutId)
    if (!result.ok) {
      return result
    }
    const body: DrawingsResponse = drawingsToWire(result.value)
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
