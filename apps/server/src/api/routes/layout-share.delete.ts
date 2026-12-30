import { err, ok } from "super-result"

import { type ShareLinkView } from "@dachart/shared/share-link-view.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { shareLinkToWire } from "../wire-mappers.js"

export default {
  method: "delete",
  path: "/api/v1/layouts/:id/shares/:shareId",
  auth: "user",
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    const shareId = route.pathId("shareId")
    if (layoutId === undefined || shareId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.shareService.revoke(userId, layoutId, shareId)
    if (!result.ok) {
      return result
    }
    const body: ShareLinkView = shareLinkToWire(ctx.deps, route.context, result.value)
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
