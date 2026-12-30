import type { SeriesPlotView } from "../../../shared/results.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/series-plots",
  auth: "caller",
  handler: async (ctx, route) => {
    const c = route.context
    const { userId } = await route.caller()
    const resultIdRaw = c.req.query("resultId")
    let resultId: number | undefined
    if (resultIdRaw !== undefined && resultIdRaw !== "") {
      const parsedId = Number(resultIdRaw)
      if (!Number.isInteger(parsedId) || parsedId < 1) {
        throw new HttpProblem(400, "Invalid Result Id", "Query parameter resultId is invalid.")
      }
      resultId = parsedId
    }
    const page = await ctx.deps.seriesPlotService.list(userId, route.page(), resultId)
    return jsonResponse(
      200,
      pageToWire(page, (item: SeriesPlotView) => item),
    )
  },
} satisfies RouteDefinition
