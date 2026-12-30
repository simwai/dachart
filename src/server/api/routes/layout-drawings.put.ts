import { err, ok } from "super-result"

import { type DrawingsResponse } from "../../../shared/drawings-response.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { MAX_DRAWINGS_BODY_BYTES, readSaveDrawingsRequest } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"
import { drawingsToWire } from "../wire-mappers.js"

export default {
  method: "put",
  path: "/api/v1/layouts/:id/drawings",
  auth: "user",
  bodyLimit: MAX_DRAWINGS_BODY_BYTES,
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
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
    const requestResult = readSaveDrawingsRequest(bodyResult.value)
    if (!requestResult.ok) {
      return requestResult
    }
    const request = requestResult.value
    const result = await ctx.deps.drawingService.replace(userId, layoutId, {
      drawings: request.drawings,
    })
    if (!result.ok) {
      return result
    }
    const body: DrawingsResponse = drawingsToWire(result.value)
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
