import type { ShareLinkView } from "../../../shared/share.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { shareLinkToWire } from "../wire-mappers.js"

// Share management is session-only, like layout deletion: an API
// token that can read a layout must not be able to publish it to the
// open web.
export default {
  method: "post",
  path: "/api/v1/layouts/:id/shares",
  auth: "user",
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const result = await ctx.deps.shareService.create(userId, layoutId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: ShareLinkView = shareLinkToWire(
      ctx.deps,
      route.context,
      result.value.record,
      result.value.token,
    )
    return jsonResponse(201, body)
  },
} satisfies RouteDefinition
