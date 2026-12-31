import { err, ok } from "super-result"

import { createScriptAlertRequestSchema } from "@dachart/shared/api-types.js"
import { CRYPTO_TIMEFRAMES } from "@dachart/shared/candle-helpers.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { scriptAlertToWire } from "../wire-mappers.js"

export default {
  method: "post",
  path: "/api/v1/script-alerts",
  auth: "user",
  handler: async (ctx, route) => {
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
    const parsed = createScriptAlertRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Body",
          "Expected a JSON object with a valid scriptId, symbolId, timeframe and conditionTitle.",
        ),
      )
    }
    if (!CRYPTO_TIMEFRAMES.includes(parsed.data.timeframe)) {
      return err(
        new HttpProblem(
          400,
          "Invalid Timeframe",
          `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
        ),
      )
    }
    const result = await ctx.deps.scriptAlertService.create(userId, {
      scriptId: Number(parsed.data.scriptId),
      symbolId: parsed.data.symbolId,
      timeframe: parsed.data.timeframe,
      conditionTitle: parsed.data.conditionTitle,
    })
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, scriptAlertToWire(result.value)))
  },
} satisfies RouteDefinition
