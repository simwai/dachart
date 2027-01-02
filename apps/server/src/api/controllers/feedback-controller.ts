import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { submitFeedbackRequestSchema } from '@dachart/shared/api-types.js'
import { type FeedbackListResponse } from '@dachart/shared/feedback-list-response.type.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse } from '../http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'
import { feedbackToWire, pageToWire } from '../wire-mappers.js'

export class FeedbackController {
  @Post('/api/v1/feedback', { auth: 'public' })
  async feedbackPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = submitFeedbackRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Body',
          'Expected a JSON object with a category (bug, idea or other) and a message.',
        ),
      )
    }
    const userIdResult = await route.optionalUserId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.feedbackService.submit({
      userId,
      email: parsed.data.email,
      category: parsed.data.category,
      message: parsed.data.message,
    })
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, feedbackToWire(result.value)))
  }

  // The feedback inbox is operator-only: the admin list comes from the
  // server configuration, never from anything a client can send.
  @Get('/api/v1/feedback', { auth: 'user' })
  async listGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const me = await ctx.deps.authService.me(userId)
    if (!me.ok) {
      return me
    }
    if (!me.value.isAdmin) {
      return err(new HttpProblem(403, 'Forbidden', 'The feedback inbox is not available.'))
    }
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const listPage = await ctx.deps.feedbackService.list(page)
    const body: FeedbackListResponse = pageToWire(listPage, feedbackToWire)
    return ok(jsonResponse(200, body))
  }
}
