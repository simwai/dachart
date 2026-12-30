import { err, ok } from "super-result"

import { openChartRequestSchema } from "../../../shared/results.js"
import { type PendingViewView } from "../../../shared/pending-view-view.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "post",
  path: "/api/v1/mcp/open-chart",
  auth: "caller",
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
    const parsed = openChartRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Chart Intent",
          "Expected a JSON object with a valid symbolId, source and timeframe.",
        ),
      )
    }
    const result = await ctx.deps.pendingViewService.set(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: PendingViewView = result.value
    return ok(jsonResponse(201, responseBody))
  },
} satisfies RouteDefinition
