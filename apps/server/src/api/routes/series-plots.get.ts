import { err, ok } from "super-result"

import { type SeriesPlotView } from "@dachart/shared/series-plot-view.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/series-plots",
  auth: "caller",
  handler: async (ctx, route) => {
    const c = route.context
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const resultIdRaw = c.req.query("resultId")
    let resultId: number | undefined
    if (resultIdRaw !== undefined && resultIdRaw !== "") {
      const parsedId = Number(resultIdRaw)
      if (!Number.isInteger(parsedId) || parsedId < 1) {
        return err(
          new HttpProblem(400, "Invalid Result Id", "Query parameter resultId is invalid."),
        )
      }
      resultId = parsedId
    }
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const servicePage = await ctx.deps.seriesPlotService.list(userId, page, resultId)
    return ok(
      jsonResponse(
        200,
        pageToWire(servicePage, (item: SeriesPlotView) => item),
      ),
    )
  },
} satisfies RouteDefinition
