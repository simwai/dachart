import type { ShareLinkView } from "../../../shared/share.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"
import { shareLinkToWire } from "../wire-mappers.js"

export default {
  method: "delete",
  path: "/api/v1/layouts/:id/shares/:shareId",
  auth: "user",
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    const shareId = route.pathId("shareId")
    if (layoutId === undefined || shareId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const result = await ctx.deps.shareService.revoke(userId, layoutId, shareId)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: ShareLinkView = shareLinkToWire(ctx.deps, route.context, result.value)
    return jsonResponse(200, body)
  },
} satisfies RouteDefinition
