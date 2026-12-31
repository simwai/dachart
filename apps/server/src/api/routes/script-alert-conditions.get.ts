import { err, ok } from "super-result"

import { type ScriptAlertConditionsResponse } from "@dachart/shared/script-alert-conditions-response.js"
import { CRYPTO_TIMEFRAMES } from "@dachart/shared/candle-helpers.js"
import { SYMBOL_ID_PATTERN } from "@dachart/shared/candle-schemas.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { readPathId } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"

// The registrar mounts literal segments before parameter ones, so
// this path wins over /api/v1/script-alerts/:id even though the route
// files are discovered alphabetically.
export default {
  method: "get",
  path: "/api/v1/script-alerts/conditions",
  auth: "user",
  handler: async (ctx, route) => {
    const c = route.context
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const scriptId = readPathId(c.req.query("scriptId"))
    const symbolId = c.req.query("symbolId") ?? ""
    const timeframe = c.req.query("timeframe") ?? ""
    if (scriptId === undefined || !SYMBOL_ID_PATTERN.test(symbolId)) {
      return err(
        new HttpProblem(
          400,
          "Invalid Query",
          "Expected a numeric scriptId and a valid symbolId query parameter.",
        ),
      )
    }
    if (!CRYPTO_TIMEFRAMES.includes(timeframe)) {
      return err(
        new HttpProblem(
          400,
          "Invalid Timeframe",
          `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(", ")}.`,
        ),
      )
    }
    const result = await ctx.deps.scriptAlertService.enumerateConditions(
      userId,
      scriptId,
      symbolId,
      timeframe,
    )
    if (!result.ok) {
      return result
    }
    const body: ScriptAlertConditionsResponse = { conditions: result.value }
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
