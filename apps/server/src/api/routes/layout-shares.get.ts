import { err, ok } from "super-result"

import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { shareLinkToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/layouts/:id/shares",
  auth: "user",
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.shareService.list(userId, layoutId)
    if (!result.ok) {
      return result
    }
    return ok(
      jsonResponse(200, {
        data: result.value.map((record) => shareLinkToWire(ctx.deps, route.context, record)),
      }),
    )
  },
} satisfies RouteDefinition
