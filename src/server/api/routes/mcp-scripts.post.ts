import { jsonResponse, problemResponse } from "../http-problem.js"
import { MAX_SCRIPT_BODY_BYTES, readSaveScriptRequest } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"
import { scriptToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/mcp/scripts",
  auth: "caller",
  bodyLimit: MAX_SCRIPT_BODY_BYTES,
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const request = readSaveScriptRequest(await route.jsonBody())
    const result = await ctx.deps.scriptService.create(userId, request.name, request.source)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(201, scriptToWire(result.value))
  },
} satisfies RouteDefinition
