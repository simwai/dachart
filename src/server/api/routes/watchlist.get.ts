import type { WatchlistResponse } from "../../../shared/api-types.js"
import { jsonResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { pageToWire, watchlistItemToWire } from "../wire-mappers.js"

export default {
  method: "get",
  path: "/api/v1/watchlist",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const page = await ctx.deps.watchlistService.list(userId, route.page())
    const body: WatchlistResponse = pageToWire(page, watchlistItemToWire)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
