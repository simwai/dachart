import { openChartRequestSchema, type PendingViewView } from "../../../shared/results.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "post",
  path: "/api/v1/mcp/open-chart",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const parsed = openChartRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Chart Intent",
        "Expected a JSON object with a valid symbolId, source and timeframe.",
      )
    }
    const result = await ctx.deps.pendingViewService.set(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: PendingViewView = result.value
    return jsonResponse(201, body)
  },
} satisfies RouteDefinition
