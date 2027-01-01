import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type RoadmapResponse } from '@dachart/shared/roadmap-response.interface.js'
import { type RoadmapVoteResponse } from '@dachart/shared/roadmap-vote-response.interface.js'
import { castRoadmapVoteRequestSchema } from '@dachart/shared/roadmap.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse } from '../http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'

export class RoadmapController {
  // The roadmap is public by design: the landing page renders it for
  // signed-out visitors, and voting needs no account — the browser's
  // random voter id plus the per-IP limiter keep it to one vote per
  // feature per browser without turning a vote into a signup.
  @Get('/api/v1/roadmap', { auth: 'public' })
  async roadmapGet(ctx: RouteContext): Promise<Result<Response, HttpProblem>> {
    const body: RoadmapResponse = { features: await ctx.deps.roadmapService.listFeatures() }
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/roadmap/votes', { auth: 'public' })
  async votesPost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const parsed = castRoadmapVoteRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Body',
          'Expected a JSON object with a featureId and a voterId.',
        ),
      )
    }
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (!ctx.limiters.roadmapVotesPerIp.allow(route.clientKey(), nowSeconds)) {
      return err(
        new HttpProblem(
          429,
          'Too Many Votes',
          'Too many votes from this address; try again later.',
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
  }
}
