import { err, ok } from "super-result"

import { submitFeedbackRequestSchema } from "@dachart/shared/api-types.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { feedbackToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/feedback",
  auth: "public",
  handler: async (ctx, route) => {
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = submitFeedbackRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Body",
          "Expected a JSON object with a category (bug, idea or other) and a message.",
        ),
      )
    }
    const userIdResult = await route.optionalUserId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.feedbackService.submit({
      userId,
      email: parsed.data.email,
      category: parsed.data.category,
      message: parsed.data.message,
    })
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, feedbackToWire(result.value)))
  },
} satisfies RouteDefinition
