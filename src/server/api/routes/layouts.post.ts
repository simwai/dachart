import { jsonResponse, problemResponse } from "../http-problem.js"
import { MAX_LAYOUT_BODY_BYTES, readSaveLayoutRequest } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"
import { layoutToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/layouts",
  auth: "user",
  bodyLimit: MAX_LAYOUT_BODY_BYTES,
  handler: async (ctx, route) => {
    const userId = await route.userId()
    const request = readSaveLayoutRequest(await route.jsonBody())
    const result = await ctx.deps.layoutService.create(userId, request.name, request.state)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(201, layoutToWire(result.value))
  },
} satisfies RouteDefinition
