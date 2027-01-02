import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { consumePendingViewRequestSchema } from '@dachart/shared/results.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse } from '../http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'

export class PendingViewController {
  @Post('/api/v1/pending-view/consume', { auth: 'user' })
  async consumePost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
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
    const parsed = consumePendingViewRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(new HttpProblem(400, 'Invalid Body', 'Expected a JSON object with the view id.'))
    }
    const viewId = Number(parsed.data.id)
    if (!Number.isInteger(viewId) || viewId < 1) {
      return err(new HttpProblem(400, 'Invalid Body', 'The view id is not a valid id.'))
    }
    const result = await ctx.deps.pendingViewService.consume(userId, viewId)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, { consumed: true }))
  }

  @Get('/api/v1/pending-view', { auth: 'user' })
  async pendingViewGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const view = await ctx.deps.pendingViewService.latest(userId)
    return ok(jsonResponse(200, view ?? null))
  }
}
