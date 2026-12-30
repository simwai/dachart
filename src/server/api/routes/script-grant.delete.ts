import type { ScriptGrantView } from "../../../shared/share.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "delete",
  path: "/api/v1/scripts/:id/grants/:grantId",
  auth: "user",
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    const grantId = route.pathId("grantId")
    if (scriptId === undefined || grantId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const result = await ctx.deps.scriptGrantService.revoke(userId, scriptId, grantId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: ScriptGrantView = result.value
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
