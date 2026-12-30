import { err, ok } from "super-result"

import { consumePendingViewRequestSchema } from "@dachart/shared/results.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "post",
  path: "/api/v1/pending-view/consume",
  auth: "user",
  handler: async (ctx, route) => {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = consumePendingViewRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(new HttpProblem(400, "Invalid Body", "Expected a JSON object with the view id."))
    }
    const viewId = Number(parsed.data.id)
    if (!Number.isInteger(viewId) || viewId < 1) {
      return err(new HttpProblem(400, "Invalid Body", "The view id is not a valid id."))
    }
    const result = await ctx.deps.pendingViewService.consume(userId, viewId)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, { consumed: true }))
  },
} satisfies RouteDefinition
