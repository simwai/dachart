import { err, ok } from "super-result"

import { updateAlertRequestSchema } from "@dachart/shared/api-types.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { scriptAlertToWire } from "../wire-mappers.js"

export default {
  method: "patch",
  path: "/api/v1/script-alerts/:id",
  auth: "user",
  handler: async (ctx, route) => {
    const alertId = route.pathId("id")
    if (alertId === undefined) {
      return err(notFoundProblem(route.context))
    }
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
    const parsed = updateAlertRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(400, "Invalid Body", "Expected a JSON object with an active flag."),
      )
    }
    const result = await ctx.deps.scriptAlertService.setActive(userId, alertId, parsed.data.active)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, scriptAlertToWire(result.value)))
  },
} satisfies RouteDefinition
