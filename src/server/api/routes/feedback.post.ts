import { submitFeedbackRequestSchema } from "../../../shared/api-types.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { feedbackToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/feedback",
  auth: "public",
  handler: async (ctx, route) => {
    const parsed = submitFeedbackRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a category (bug, idea or other) and a message.",
      )
    }
    const userId = await route.optionalUserId()
    const result = await ctx.deps.feedbackService.submit({
      userId,
      email: parsed.data.email,
      category: parsed.data.category,
      message: parsed.data.message,
    })
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(201, feedbackToWire(result.value))
  },
} satisfies RouteDefinition
