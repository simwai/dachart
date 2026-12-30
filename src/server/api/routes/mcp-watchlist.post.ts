import { addWatchlistItemRequestSchema } from "../../../shared/api-types.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { watchlistItemToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/mcp/watchlist",
  auth: "caller",
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const ref = addWatchlistItemRequestSchema.safeParse(await route.jsonBody())
    if (!ref.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a valid symbolId and source.",
      )
    }
    const result = await ctx.deps.watchlistService.add(userId, ref.data)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(201, watchlistItemToWire(result.value))
  },
} satisfies RouteDefinition
