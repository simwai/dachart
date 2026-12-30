import { err, ok } from "super-result"

import { type ScriptAccessResponse } from "../../../shared/script-access-response.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

// The one question every surface that could hand a script to an
// account asks first; the answer never includes the source itself.
export default {
  method: "get",
  path: "/api/v1/scripts/:id/access",
  auth: "caller",
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    if (scriptId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const level = await ctx.deps.scriptGrantService.accessLevel(scriptId, userId)
    const body: ScriptAccessResponse = { level }
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
