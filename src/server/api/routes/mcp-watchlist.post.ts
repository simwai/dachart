import { err, ok } from "super-result"

import { addWatchlistItemRequestSchema } from "../../../shared/api-types.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { watchlistItemToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/mcp/watchlist",
  auth: "caller",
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
    const ref = addWatchlistItemRequestSchema.safeParse(body)
    if (!ref.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Body",
          "Expected a JSON object with a valid symbolId and source.",
        ),
      )
    }
    const result = await ctx.deps.watchlistService.add(userId, ref.data)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, watchlistItemToWire(result.value)))
  },
} satisfies RouteDefinition
