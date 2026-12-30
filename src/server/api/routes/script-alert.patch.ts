import { updateAlertRequestSchema } from "../../../shared/api-types.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { scriptAlertToWire } from "../wire-mappers.js"

export default {
  method: "patch",
  path: "/api/v1/script-alerts/:id",
  auth: "user",
  handler: async (ctx, route) => {
    const alertId = route.pathId("id")
    if (alertId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const parsed = updateAlertRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(400, "Invalid Body", "Expected a JSON object with an active flag.")
    }
    const result = await ctx.deps.scriptAlertService.setActive(userId, alertId, parsed.data.active)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(200, scriptAlertToWire(result.value))
  },
} satisfies RouteDefinition
