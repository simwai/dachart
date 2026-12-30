import type { SeriesPlotView } from "../../../shared/results.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "get",
  path: "/api/v1/series-plots/:id",
  auth: "caller",
  handler: async (ctx, route) => {
    const plotId = route.pathId("id")
    if (plotId === undefined) {
      throw notFoundProblem(route.context)
    }
    const { userId } = await route.caller()
    const result = await ctx.deps.seriesPlotService.get(userId, plotId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: SeriesPlotView = result.value
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
