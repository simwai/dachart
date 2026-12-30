import { err, ok } from "super-result"

import { type ScriptGrantView } from "../../../shared/script-grant-view.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "delete",
  path: "/api/v1/scripts/:id/grants/:grantId",
  auth: "user",
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    const grantId = route.pathId("grantId")
    if (scriptId === undefined || grantId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.scriptGrantService.revoke(userId, scriptId, grantId)
    if (!result.ok) {
      return result
    }
    const body: ScriptGrantView = result.value
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
