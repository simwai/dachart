import { publishShareSnapshotRequestSchema } from "../../../shared/share.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, notFoundProblem, problemResponse } from "../http-problem.js"
import { MAX_SNAPSHOT_BODY_BYTES } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "put",
  path: "/api/v1/layouts/:id/share-snapshot",
  auth: "user",
  bodyLimit: MAX_SNAPSHOT_BODY_BYTES,
  handler: async (ctx, route) => {
    const layoutId = route.pathId("id")
    if (layoutId === undefined) {
      throw notFoundProblem(route.context)
    }
    const userId = await route.userId()
    const parsed = publishShareSnapshotRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Snapshot",
        "The snapshot does not match the share snapshot contract.",
      )
    }
    const result = await ctx.deps.shareService.publish(userId, layoutId, parsed.data)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    return jsonResponse(200, { publishedAt: result.value.publishedAt })
  },
} satisfies RouteDefinition
