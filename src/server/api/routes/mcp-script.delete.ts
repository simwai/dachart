import { notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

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
      throw notFoundProblem(route.context)
    }
    const { userId } = await route.caller()
    const result = await ctx.deps.scriptService.remove(userId, scriptId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return new Response(null, { status: 204 })
  },
} satisfies RouteDefinition
