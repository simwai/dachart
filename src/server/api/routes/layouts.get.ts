import type { LayoutListResponse } from "../../../shared/api-types.js"
import { jsonResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { layoutToWire, pageToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/layouts",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const page = await ctx.deps.layoutService.list(userId, route.page())
    const body: LayoutListResponse = pageToWire(page, layoutToWire)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
