import { removeIndicatorRequestSchema, type McpLayoutDetailView } from "../../../shared/results.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "post",
  path: "/api/v1/mcp/layout-studies/remove",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const parsed = removeIndicatorRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Indicator Request",
        "Expected a JSON object with layoutId and studyId.",
      )
    }
    const result = await ctx.deps.layoutManagementService.removeIndicator(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: McpLayoutDetailView = result.value
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
