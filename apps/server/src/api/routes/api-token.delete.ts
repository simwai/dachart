import { err, ok } from "super-result"

import { notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "delete",
  path: "/api/v1/api-tokens/:id",
  auth: "user",
  handler: async (ctx, route) => {
    const tokenId = route.pathId("id")
    if (tokenId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.apiTokenService.revoke(userId, tokenId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  },
} satisfies RouteDefinition
