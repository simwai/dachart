import type { ScriptAccessResponse } from "../../../shared/share.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

// The one question every surface that could hand a script to an
// account asks first; the answer never includes the source itself.
export default {
  method: "get",
  path: "/api/v1/scripts/:id/access",
  auth: "caller",
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    if (scriptId === undefined) {
      throw notFoundProblem(route.context)
    }
    const { userId } = await route.caller()
    const level = await ctx.deps.scriptGrantService.accessLevel(scriptId, userId)
    const body: ScriptAccessResponse = { level }
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
