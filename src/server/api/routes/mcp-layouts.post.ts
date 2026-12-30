import { err, ok } from "super-result"

import { createMcpLayoutRequestSchema } from "../../../shared/results.js"
import { type McpLayoutDetailView } from "../../../shared/mcp-layout-detail-view.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

// Layout management: the MCP surface may create layouts and edit
// their panes and studies, always through the layout persistence the
// UI uses. Deleting a layout is not routed here at all — the only
// DELETE /api/v1/layouts/:id is session-only.
export default {
  method: "post",
  path: "/api/v1/mcp/layouts",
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
    const parsed = createMcpLayoutRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Layout Request",
          "Expected a JSON object with a name and 1 to 4 panes (symbolId, source, timeframe, optional chartType).",
        ),
      )
    }
    const result = await ctx.deps.layoutManagementService.createLayout(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: McpLayoutDetailView = result.value
    return ok(jsonResponse(201, responseBody))
  },
} satisfies RouteDefinition
