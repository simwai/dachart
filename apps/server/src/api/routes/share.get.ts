import { err, ok } from "super-result"

import { shareTokenSchema } from "@dachart/shared/share.js"
import { type ShareView } from "@dachart/shared/share-view.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"
import { shareNotFound } from "../wire-mappers.js"

// The public share surface: the token is the whole credential, and
// the responses are built from the published snapshot only, so no
// layout state (and with it no script source) can appear here.
export default {
  method: "get",
  path: "/api/v1/shares/:token",
  auth: "public",
  handler: async (ctx, route) => {
    const token = shareTokenSchema.safeParse(route.context.req.param("token"))
    if (!token.success) {
      return err(shareNotFound())
    }
    const resolved = await ctx.deps.shareService.resolve(token.data)
    if (resolved === undefined) {
      return err(shareNotFound())
    }
    const body: ShareView = resolved
    return ok(jsonResponse(200, body))
  },
} satisfies RouteDefinition
