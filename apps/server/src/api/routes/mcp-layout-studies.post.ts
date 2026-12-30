import { err, ok } from "super-result"

import { addIndicatorRequestSchema } from "@dachart/shared/results.js"
import { type McpLayoutDetailView } from "@dachart/shared/mcp-layout-detail-view.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "post",
  path: "/api/v1/mcp/layout-studies",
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
    const parsed = addIndicatorRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Indicator Request",
          "Expected layoutId, paneIndex, exactly one of scriptId or scriptName, and optional input overrides.",
        ),
      )
    }
    const result = await ctx.deps.layoutManagementService.addIndicator(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: McpLayoutDetailView = result.value
    return ok(jsonResponse(200, responseBody))
  },
} satisfies RouteDefinition
