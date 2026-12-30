import { castRoadmapVoteRequestSchema, type RoadmapVoteResponse } from "../../../shared/roadmap.js"
import { HttpProblem } from "../../errors.js"
import { jsonResponse, problemResponse } from "../http-problem.js"
import type { RouteDefinition } from "../route-context.js"

export default {
  method: "post",
  path: "/api/v1/roadmap/votes",
  auth: "public",
  handler: async (ctx, route) => {
    const parsed = castRoadmapVoteRequestSchema.safeParse(await route.jsonBody())
    if (!parsed.success) {
      throw new HttpProblem(
        400,
        "Invalid Body",
        "Expected a JSON object with a featureId and a voterId.",
      )
    }
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (!ctx.limiters.roadmapVotesPerIp.allow(route.clientKey(), nowSeconds)) {
      throw new HttpProblem(
        429,
        "Too Many Votes",
        "Too many votes from this address; try again later.",
      )
    }
    const result = await ctx.deps.roadmapService.castVote(
      parsed.data.featureId,
      parsed.data.voterId,
    )
    if (!result.ok) {
      return problemResponse(route.context, result.error.toProblem(route.context.req.path))
    }
    const body: RoadmapVoteResponse = result.value
    return jsonResponse(body.counted ? 201 : 200, body)
  },
} satisfies RouteDefinition
