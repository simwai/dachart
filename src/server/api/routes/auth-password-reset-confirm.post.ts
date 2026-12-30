import { passwordResetConfirmSchema } from "../../../shared/api-types.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "post",
  path: "/api/v1/auth/password-reset/confirm",
  auth: "public",
  handler: async (ctx, route) => {
    const parsed = passwordResetConfirmSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a token and a password.",
      )
    }
    const result = await ctx.deps.passwordResetService.confirmReset(
      parsed.data.token,
      parsed.data.password,
    )
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(200, { reset: true })
  },
} satisfies RouteDefinition
