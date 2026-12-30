import { ok } from "super-result"

import { jsonResponse } from "../http-problem.js"
import { MAX_SCRIPT_BODY_BYTES, readSaveScriptRequest } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"
import { scriptToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/mcp/scripts",
  auth: "caller",
  bodyLimit: MAX_SCRIPT_BODY_BYTES,
  handler: async (ctx, route) => {
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const requestResult = readSaveScriptRequest(body)
    if (!requestResult.ok) {
      return requestResult
    }
    const request = requestResult.value
    const result = await ctx.deps.scriptService.create(userId, request.name, request.source)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, scriptToWire(result.value)))
  },
} satisfies RouteDefinition
