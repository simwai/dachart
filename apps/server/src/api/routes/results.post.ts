import { err, ok } from "super-result"

import { pushResultRequestSchema } from "@dachart/shared/results.js"
import { type ResultDetailView } from "@dachart/shared/result-detail-view.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { MAX_RESULT_BODY_BYTES } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "post",
  path: "/api/v1/results",
  auth: "caller",
  bodyLimit: MAX_RESULT_BODY_BYTES,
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
    const parsed = pushResultRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Result Package",
          "The package does not match the result contract (fidelityLabel and fillModel are required).",
        ),
      )
    }
    const result = await ctx.deps.resultService.create(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: ResultDetailView = result.value
    return ok(jsonResponse(201, responseBody))
  },
} satisfies RouteDefinition
