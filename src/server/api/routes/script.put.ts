import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import { MAX_SCRIPT_BODY_BYTES, readSaveScriptRequest } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"
import { scriptToWire } from "../wire-mappers.js"

export default {
  method: "put",
  path: "/api/v1/scripts/:id",
  auth: "user",
  bodyLimit: MAX_SCRIPT_BODY_BYTES,
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    if (scriptId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const request = readSaveScriptRequest(await route.jsonBody())
    const result = await ctx.deps.scriptService.update(
      userId,
      scriptId,
      request.name,
      request.source,
    )
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(200, scriptToWire(result.value))
  },
} satisfies RouteDefinition
