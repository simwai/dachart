import { err, ok } from "super-result"

import { castRoadmapVoteRequestSchema } from "@dachart/shared/roadmap.js"
import { type RoadmapVoteResponse } from "@dachart/shared/roadmap-vote-response.js"
import { HttpProblem } from "../../http-problem.js"
import { jsonResponse } from "../http-problem.js"
import { type RouteDefinition } from "../route-definition.js"

export default {
  method: "post",
  path: "/api/v1/roadmap/votes",
  auth: "public",
  handler: async (ctx, route) => {
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const parsed = castRoadmapVoteRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          "Invalid Body",
          "Expected a JSON object with a featureId and a voterId.",
        ),
      )
    }
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (!ctx.limiters.roadmapVotesPerIp.allow(route.clientKey(), nowSeconds)) {
      return err(
        new HttpProblem(
          429,
          "Too Many Votes",
          "Too many votes from this address; try again later.",
        ),
      )
    }
    const result = await ctx.deps.roadmapService.castVote(
      parsed.data.featureId,
      parsed.data.voterId,
    )
    if (!result.ok) {
      return result
    }
    const body: RoadmapVoteResponse = result.value
    return ok(jsonResponse(body.counted ? 201 : 200, body))
  },
} satisfies RouteDefinition
