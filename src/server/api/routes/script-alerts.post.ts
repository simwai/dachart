import { createScriptAlertRequestSchema } from "../../../shared/api-types.js"
import { CRYPTO_TIMEFRAMES } from "../../../shared/candle.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { scriptAlertToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/script-alerts",
  auth: "user",
  handler: async (ctx, route) => {
    const userId = await route.userId()
    const parsed = createScriptAlertRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a valid scriptId, symbolId, timeframe and conditionTitle.",
      )
    }
    if (!CRYPTO_TIMEFRAMES.includes(parsed.data.timeframe)) {
      throw new HttpProblem(
        400,
        "Invalid Timeframe",
        `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
      )
    }
    const result = await ctx.deps.scriptAlertService.create(userId, {
      scriptId: Number(parsed.data.scriptId),
      symbolId: parsed.data.symbolId,
      timeframe: parsed.data.timeframe,
      conditionTitle: parsed.data.conditionTitle,
    })
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(201, scriptAlertToWire(result.value))
  },
} satisfies RouteDefinition
