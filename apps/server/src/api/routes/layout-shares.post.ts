import { err, ok } from "super-result"

import { type ShareLinkView } from "@dachart/shared/share-link-view.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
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
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.shareService.create(userId, layoutId)
    if (!result.ok) {
      return result
    }
    const body: ShareLinkView = shareLinkToWire(
      ctx.deps,
      route.context,
      result.value.record,
      result.value.token,
    )
    return ok(jsonResponse(201, body))
  },
} satisfies RouteDefinition
