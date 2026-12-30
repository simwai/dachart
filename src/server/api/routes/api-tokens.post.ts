import {
  createApiTokenRequestSchema,
  type CreateApiTokenResponse,
} from "../../../shared/results.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

// Token management is session-only: an API token can use the routes
// below, but it can never mint or revoke credentials.
export default {
  method: "post",
  path: "/api/v1/api-tokens",
  auth: "user",
  handler: async (ctx, route) => {
    const userId = await route.userId()
    const parsed = createApiTokenRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with a token name.")
    }
    const result = await ctx.deps.apiTokenService.create(userId, parsed.data.name)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: CreateApiTokenResponse = result.value
    return jsonResponse(201, body)
  },
} satisfies RouteDefinition
