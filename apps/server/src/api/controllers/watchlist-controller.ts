import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { addWatchlistItemRequestSchema } from '@dachart/shared/api-types.js'
import { type WatchlistResponse } from '@dachart/shared/watchlist-response.type.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'
import { pageToWire, watchlistItemToWire } from '../wire-mappers.js'

export class WatchlistController {
  @Delete('/api/v1/watchlist/:id', { auth: 'user' })
  async watchlistDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const watchlistId = route.pathId('id')
    if (watchlistId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.watchlistService.remove(userId, watchlistId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  @Get('/api/v1/watchlist', { auth: 'caller' })
  async watchlistGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const listPage = await ctx.deps.watchlistService.list(userId, page)
    const body: WatchlistResponse = pageToWire(listPage, watchlistItemToWire)
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/watchlist', { auth: 'user' })
  async watchlistPost(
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
    const ref = addWatchlistItemRequestSchema.safeParse(body)
    if (!ref.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Body',
          'Expected a JSON object with a valid symbolId and source.',
        ),
      )
    }
    const result = await ctx.deps.watchlistService.add(userId, ref.data)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, watchlistItemToWire(result.value)))
  }
}
