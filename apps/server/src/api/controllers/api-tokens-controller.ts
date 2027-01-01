import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type ApiTokenView } from '@dachart/shared/api-token-view.interface.js'
import { type CreateApiTokenResponse } from '@dachart/shared/create-api-token-response.interface.js'
import { createApiTokenRequestSchema } from '@dachart/shared/results.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'

export class ApiTokensController {
  @Delete('/api/v1/api-tokens/:id', { auth: 'user' })
  async apiTokenDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const tokenId = route.pathId('id')
    if (tokenId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.apiTokenService.revoke(userId, tokenId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  @Get('/api/v1/api-tokens', { auth: 'user' })
  async apiTokensGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const body: readonly ApiTokenView[] = await ctx.deps.apiTokenService.list(userId)
    return ok(jsonResponse(200, body))
  }

  // Token management is session-only: an API token can use the routes
  // below, but it can never mint or revoke credentials.
  @Post('/api/v1/api-tokens', { auth: 'user' })
  async apiTokensPost(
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
    const parsed = createApiTokenRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(new HttpProblem(400, 'Invalid Body', 'Expected a JSON object with a token name.'))
    }
    const result = await ctx.deps.apiTokenService.create(userId, parsed.data.name)
    if (!result.ok) {
      return result
    }
    const body: CreateApiTokenResponse = result.value
    return ok(jsonResponse(201, body))
  }
}
