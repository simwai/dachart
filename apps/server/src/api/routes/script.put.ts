import { err, ok } from "super-result"

import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { MAX_SCRIPT_BODY_BYTES, readSaveScriptRequest } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"
import { scriptToWire } from "../wire-mappers.js"

export default {
  method: "put",
  path: "/api/v1/scripts/:id",
  auth: "user",
  bodyLimit: MAX_SCRIPT_BODY_BYTES,
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    if (scriptId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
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
    const result = await ctx.deps.scriptService.update(
      userId,
      scriptId,
      request.name,
      request.source,
    )
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, scriptToWire(result.value)))
  },
} satisfies RouteDefinition
