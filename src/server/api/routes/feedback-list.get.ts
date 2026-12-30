import type { FeedbackListResponse } from "../../../shared/api-types.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { feedbackToWire, pageToWire } from "../wire-mappers.js"

// The feedback inbox is operator-only: the admin list comes from the
// server configuration, never from anything a client can send.
export default {
  method: "get",
  path: "/api/v1/feedback",
  auth: "user",
  handler: async (ctx, route) => {
    const c = route.context
    const userId = await route.userId()
    const me = await ctx.deps.authService.me(userId)
    if (!me.ok) {
      return problemResponse(c, me.error.toProblem(c.req.path))
    }
    if (!me.value.isAdmin) {
      return problemResponse(
        c,
        new HttpProblem(403, "Forbidden", "The feedback inbox is not available.").toProblem(
          c.req.path,
        ),
      )
    }
    const page = await ctx.deps.feedbackService.list(route.page())
    const body: FeedbackListResponse = pageToWire(page, feedbackToWire)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
