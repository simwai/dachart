import { consumePendingViewRequestSchema } from "../../../shared/results.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "post",
  path: "/api/v1/pending-view/consume",
  auth: "user",
  handler: async (ctx, route) => {
    const userId = await route.userId()
    const parsed = consumePendingViewRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with the view id.")
    }
    const viewId = Number(parsed.data.id)
    if (!Number.isInteger(viewId) || viewId < 1) {
      throw new HttpProblem(400, "Invalid Body", "The view id is not a valid id.")
    }
    const result = await ctx.deps.pendingViewService.consume(userId, viewId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(200, { consumed: true })
  },
} satisfies RouteDefinition
