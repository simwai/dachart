import { err, ok } from "super-result"

import { publishShareSnapshotRequestSchema } from "../../../shared/share.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse, notFoundProblem } from "../http-problem.js"
import { MAX_SNAPSHOT_BODY_BYTES } from "../request-readers.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "put",
  path: "/api/v1/layouts/:id/share-snapshot",
  auth: "user",
  bodyLimit: MAX_SNAPSHOT_BODY_BYTES,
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
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = publishShareSnapshotRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Snapshot",
          "The snapshot does not match the share snapshot contract.",
        ),
      )
    }
    const result = await ctx.deps.shareService.publish(userId, layoutId, parsed.data)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, { publishedAt: result.value.publishedAt }))
  },
} satisfies RouteDefinition
