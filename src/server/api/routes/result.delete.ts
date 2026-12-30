import { err, ok } from "super-result"

import { notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

// Deleting a result is a UI act: the MCP credential that wrote it
// cannot remove it, so a compromised token cannot erase evidence.
export default {
  method: "delete",
  path: "/api/v1/results/:id",
  auth: "user",
  handler: async (ctx, route) => {
    const resultId = route.pathId("id")
    if (resultId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.resultService.remove(userId, resultId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  },
} satisfies RouteDefinition
