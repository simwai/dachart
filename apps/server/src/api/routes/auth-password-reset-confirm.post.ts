import { err, ok } from "super-result"

import { passwordResetConfirmSchema } from "@dachart/shared/api-types.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "post",
  path: "/api/v1/auth/password-reset/confirm",
  auth: "public",
  handler: async (ctx, route) => {
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = passwordResetConfirmSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(400, "Invalid Body", "Expected a JSON object with a token and a password."),
      )
    }
    const result = await ctx.deps.passwordResetService.confirmReset(
      parsed.data.token,
      parsed.data.password,
    )
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, { reset: true }))
  },
} satisfies RouteDefinition
