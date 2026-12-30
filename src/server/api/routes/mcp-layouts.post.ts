import { createMcpLayoutRequestSchema, type McpLayoutDetailView } from "../../../shared/results.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

// Layout management: the MCP surface may create layouts and edit
// their panes and studies, always through the layout persistence the
// UI uses. Deleting a layout is not routed here at all — the only
// DELETE /api/v1/layouts/:id is session-only.
export default {
  method: "post",
  path: "/api/v1/mcp/layouts",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const parsed = createMcpLayoutRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Layout Request",
        "Expected a JSON object with a name and 1 to 4 panes (symbolId, source, timeframe, optional chartType).",
      )
    }
    const result = await ctx.deps.layoutManagementService.createLayout(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: McpLayoutDetailView = result.value
    return jsonResponse(201, body)
  },
} satisfies RouteDefinition
