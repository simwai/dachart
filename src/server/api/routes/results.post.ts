import { pushResultRequestSchema, type ResultDetailView } from "../../../shared/results.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import { MAX_RESULT_BODY_BYTES } from "../request-readers.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "post",
  path: "/api/v1/results",
  auth: "caller",
  bodyLimit: MAX_RESULT_BODY_BYTES,
  handler: async (ctx, route) => {
    const { userId } = await route.caller()
    const parsed = pushResultRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Result Package",
        "The package does not match the result contract (fidelityLabel and fillModel are required).",
      )
    }
    const result = await ctx.deps.resultService.create(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: ResultDetailView = result.value
    return jsonResponse(201, body)
  },
} satisfies RouteDefinition
