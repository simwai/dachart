import { err, ok } from "super-result"

import { notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

// Script deletion is routed here, unlike result and layout deletion:
// a library script is replaceable working material, and the library
// never overwrites on save, so a dead entry could otherwise only be
// cleaned up in the UI. Layouts referencing the script keep their own
// stored study state; removing the library row does not cascade.
export default {
  method: "delete",
  path: "/api/v1/mcp/scripts/:id",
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
    const result = await ctx.deps.scriptService.remove(userId, scriptId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  },
} satisfies RouteDefinition
