import { err, ok } from "super-result"

import { pushSeriesRequestSchema } from "@dachart/shared/results.js"
import { type SeriesPlotView } from "@dachart/shared/series-plot-view.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { MAX_SERIES_BODY_BYTES } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "post",
  path: "/api/v1/series-plots",
  auth: "caller",
  bodyLimit: MAX_SERIES_BODY_BYTES,
  handler: async (ctx, route) => {
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = pushSeriesRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(400, "Invalid Series Plot", "The plot does not match the series contract."),
      )
    }
    const result = await ctx.deps.seriesPlotService.create(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const view: SeriesPlotView = result.value
    return ok(jsonResponse(201, view))
  },
} satisfies RouteDefinition
