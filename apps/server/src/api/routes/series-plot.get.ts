import { err, ok } from "super-result"

import { type SeriesPlotView } from "@dachart/shared/series-plot-view.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "get",
  path: "/api/v1/series-plots/:id",
  auth: "caller",
  handler: async (ctx, route) => {
    const plotId = route.pathId("id")
    if (plotId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const result = await ctx.deps.seriesPlotService.get(userId, plotId)
    if (!result.ok) {
      return result
    }
    const body: SeriesPlotView = result.value
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
