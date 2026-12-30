import { createAlertRequestSchema } from "../../../shared/api-types.js"
import { CRYPTO_TIMEFRAMES } from "../../../shared/candle.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { alertToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/alerts",
  auth: "user",
  handler: async (ctx, route) => {
    const userId = await route.userId()
    const parsed = createAlertRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a valid symbolId, timeframe, condition and level.",
      )
    }
    if (!CRYPTO_TIMEFRAMES.includes(parsed.data.timeframe)) {
      throw new HttpProblem(
        400,
        "Invalid Timeframe",
        `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
      )
    }
    const result = await ctx.deps.alertService.create(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(201, alertToWire(result.value))
  },
} satisfies RouteDefinition
