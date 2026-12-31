import { err, ok } from "super-result"

import { createApiTokenRequestSchema } from "@dachart/shared/results.js"
import { type CreateApiTokenResponse } from "@dachart/shared/create-api-token-response.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

// Token management is session-only: an API token can use the routes
// below, but it can never mint or revoke credentials.
export default {
  method: "post",
  path: "/api/v1/api-tokens",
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
    const parsed = createApiTokenRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(new HttpProblem(400, "Invalid Body", "Expected a JSON object with a token name."))
    }
    const result = await ctx.deps.apiTokenService.create(userId, parsed.data.name)
    if (!result.ok) {
      return result
    }
    const body: CreateApiTokenResponse = result.value
    return ok(jsonResponse(201, body))
  },
} satisfies RouteDefinition
