import { pushSeriesRequestSchema, type SeriesPlotView } from "../../../shared/results.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import { MAX_SERIES_BODY_BYTES } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "post",
  path: "/api/v1/series-plots",
  auth: "caller",
  bodyLimit: MAX_SERIES_BODY_BYTES,
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const parsed = pushSeriesRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Series Plot",
        "The plot does not match the series contract.",
      )
    }
    const result = await ctx.deps.seriesPlotService.create(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: SeriesPlotView = result.value
    return jsonResponse(201, body)
  },
} satisfies RouteDefinition
