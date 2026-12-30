import type { DrawingsResponse } from "../../../shared/api-types.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import { MAX_DRAWINGS_BODY_BYTES, readSaveDrawingsRequest } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"
import { drawingsToWire } from "../wire-mappers.js"

export default {
  method: "put",
  path: "/api/v1/layouts/:id/drawings",
  auth: "user",
  bodyLimit: MAX_DRAWINGS_BODY_BYTES,
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const request = readSaveDrawingsRequest(await route.jsonBody())
    const result = await ctx.deps.drawingService.replace(userId, layoutId, {
      drawings: request.drawings,
    })
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: DrawingsResponse = drawingsToWire(result.value)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
