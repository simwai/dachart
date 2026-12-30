import { err, ok } from "super-result"

import { createScriptGrantRequestSchema } from "../../../shared/share.js"
import { type ScriptGrantView } from "../../../shared/script-grant-view.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

// Grant management is the owner's alone, session-only: a grant is a
// credential decision, so an API token cannot mint one either.
export default {
  method: "post",
  path: "/api/v1/scripts/:id/grants",
  auth: "user",
  handler: async (ctx, route) => {
    const scriptId = route.pathId("id")
    if (scriptId === undefined) {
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
    const parsed = createScriptGrantRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Body",
          "Expected a JSON object with a grantee email and a level of usage or source.",
        ),
      )
    }
    const result = await ctx.deps.scriptGrantService.grant(
      userId,
      scriptId,
      parsed.data.granteeEmail,
      parsed.data.level,
    )
    if (!result.ok) {
      return result
    }
    const view: ScriptGrantView = result.value
    return ok(jsonResponse(201, view))
  },
} satisfies RouteDefinition
