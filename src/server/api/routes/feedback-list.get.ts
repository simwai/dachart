import { err, ok } from "super-result"

import type { FeedbackListResponse } from "../../../shared/api-types.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { feedbackToWire, pageToWire } from "../wire-mappers.js"

// The feedback inbox is operator-only: the admin list comes from the
// server configuration, never from anything a client can send.
export default {
  method: "get",
  path: "/api/v1/feedback",
  auth: "user",
  handler: async (ctx, route) => {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const me = await ctx.deps.authService.me(userId)
    if (!me.ok) {
      return me
    }
    if (!me.value.isAdmin) {
      return err(new HttpProblem(403, "Forbidden", "The feedback inbox is not available."))
    }
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const listPage = await ctx.deps.feedbackService.list(page)
    const body: FeedbackListResponse = pageToWire(listPage, feedbackToWire)
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
