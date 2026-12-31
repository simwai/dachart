import { err, ok } from "super-result"

import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { MAX_LAYOUT_BODY_BYTES, readSaveLayoutRequest } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"
import { layoutToWire } from "../wire-mappers.js"

export default {
  method: "put",
  path: "/api/v1/layouts/:id",
  auth: "user",
  bodyLimit: MAX_LAYOUT_BODY_BYTES,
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
    const body = bodyResult.value
    const requestResult = readSaveLayoutRequest(body)
    if (!requestResult.ok) {
      return requestResult
    }
    const request = requestResult.value
    const result = await ctx.deps.layoutService.update(
      userId,
      layoutId,
      request.name,
      request.state,
    )
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, layoutToWire(result.value)))
  },
} satisfies RouteDefinition
