import { err, ok } from "super-result"

import { setPaneSymbolRequestSchema } from "../../../shared/results.js"
import { type McpLayoutDetailView } from "../../../shared/mcp-layout-detail-view.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "post",
  path: "/api/v1/mcp/layout-pane-symbol",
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
    const parsed = setPaneSymbolRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Pane Request",
          "Expected layoutId, paneIndex and a valid symbolId, source and timeframe.",
        ),
      )
    }
    const result = await ctx.deps.layoutManagementService.setPaneSymbol(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: McpLayoutDetailView = result.value
    return ok(jsonResponse(200, responseBody))
  },
} satisfies RouteDefinition
