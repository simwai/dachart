import { createScriptGrantRequestSchema, type ScriptGrantView } from "../../../shared/share.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

// Grant management is the owner's alone, session-only: a grant is a
// credential decision, so an API token cannot mint one either.
export default {
  method: "post",
  path: "/api/v1/scripts/:id/grants",
  auth: "user",
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    if (scriptId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const parsed = createScriptGrantRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a grantee email and a level of usage or source.",
      )
    }
    const result = await ctx.deps.scriptGrantService.grant(
      userId,
      scriptId,
      parsed.data.granteeEmail,
      parsed.data.level,
    )
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: ScriptGrantView = result.value
    return jsonResponse(201, body)
  },
} satisfies RouteDefinition
