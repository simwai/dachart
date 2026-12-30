import { err, ok } from "super-result"

import { passwordResetRequestSchema } from "../../../shared/api-types.js"
import { validateEmail } from "../../auth/auth-service.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { shareBaseUrl } from "../wire-mappers.js"

// The answer is the same whether the email has an account, the
// address is malformed, or the rate limit has quietly stopped the
// work: anything else would turn this endpoint into an account
// oracle. Only a body that is not even the right shape is a 400.
export default {
  method: "post",
  path: "/api/v1/auth/password-reset/request",
  auth: "public",
  handler: async (ctx, route) => {
    const c = route.context
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = passwordResetRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(new HttpProblem(400, "Invalid Body", "Expected a JSON object with an email."))
    }
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (
      ctx.limiters.passwordResetPerIp.allow(route.clientKey(), nowSeconds) &&
      validateEmail(parsed.data.email) === undefined
    ) {
      await ctx.deps.passwordResetService.requestReset(parsed.data.email, shareBaseUrl(ctx.deps, c))
    }
    return ok(jsonResponse(202, { accepted: true }))
  },
} satisfies RouteDefinition
