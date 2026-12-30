import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import { MAX_LAYOUT_BODY_BYTES, readSaveLayoutRequest } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"
import { layoutToWire } from "../wire-mappers.js"

export default {
  method: "put",
  path: "/api/v1/layouts/:id",
  auth: "user",
  bodyLimit: MAX_LAYOUT_BODY_BYTES,
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const request = readSaveLayoutRequest(await route.jsonBody())
    const result = await ctx.deps.layoutService.update(
      userId,
      layoutId,
      request.name,
      request.state,
    )
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(200, layoutToWire(result.value))
  },
} satisfies RouteDefinition
