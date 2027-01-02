import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type LayoutListResponse } from '@dachart/shared/layout-list-response.type.js'
import { type DrawingsResponse } from '@dachart/shared/drawings-response.interface.js'
import { type ShareLinkView } from '@dachart/shared/share-link-view.interface.js'
import { publishShareSnapshotRequestSchema } from '@dachart/shared/share.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import {
  MAX_DRAWINGS_BODY_BYTES,
  MAX_LAYOUT_BODY_BYTES,
  MAX_SNAPSHOT_BODY_BYTES,
  readSaveDrawingsRequest,
  readSaveLayoutRequest,
} from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'
import { Put } from '../routing/put.js'
import { drawingsToWire, layoutToWire, pageToWire, shareLinkToWire } from '../wire-mappers.js'

export class LayoutsController {
  @Get('/api/v1/layouts/:id/drawings', { auth: 'caller' })
  async drawingsGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const layoutId = route.pathId('id')
    if (layoutId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const result = await ctx.deps.drawingService.get(caller.userId, layoutId)
    if (!result.ok) {
      return result
    }
    const body: DrawingsResponse = drawingsToWire(result.value)
    return ok(jsonResponse(200, body))
  }

  @Put('/api/v1/layouts/:id/drawings', { auth: 'user', bodyLimit: MAX_DRAWINGS_BODY_BYTES })
  async drawingsPut(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const layoutId = route.pathId('id')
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
    const requestResult = readSaveDrawingsRequest(bodyResult.value)
    if (!requestResult.ok) {
      return requestResult
    }
    const request = requestResult.value
    const result = await ctx.deps.drawingService.replace(userId, layoutId, {
      drawings: request.drawings,
    })
    if (!result.ok) {
      return result
    }
    const body: DrawingsResponse = drawingsToWire(result.value)
    return ok(jsonResponse(200, body))
  }

  @Delete('/api/v1/layouts/:id', { auth: 'user' })
  async layoutDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const layoutId = route.pathId('id')
    if (layoutId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.layoutService.remove(userId, layoutId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  @Put('/api/v1/layouts/:id', { auth: 'user', bodyLimit: MAX_LAYOUT_BODY_BYTES })
  async layoutPut(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const layoutId = route.pathId('id')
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
    const requestResult = readSaveLayoutRequest(body)
    if (!requestResult.ok) {
      return requestResult
    }
    const request = requestResult.value
    const result = await ctx.deps.layoutService.update(
      userId,
      layoutId,
      request.name,
      request.state,
    )
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, layoutToWire(result.value)))
  }

  @Get('/api/v1/layouts', { auth: 'caller' })
  async layoutsGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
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
    const servicePage = await ctx.deps.layoutService.list(userId, page)
    const body: LayoutListResponse = pageToWire(servicePage, layoutToWire)
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/layouts', { auth: 'user', bodyLimit: MAX_LAYOUT_BODY_BYTES })
  async layoutsPost(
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
    const requestResult = readSaveLayoutRequest(body)
    if (!requestResult.ok) {
      return requestResult
    }
    const request = requestResult.value
    const result = await ctx.deps.layoutService.create(userId, request.name, request.state)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, layoutToWire(result.value)))
  }

  @Delete('/api/v1/layouts/:id/shares/:shareId', { auth: 'user' })
  async shareDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const layoutId = route.pathId('id')
    const shareId = route.pathId('shareId')
    if (layoutId === undefined || shareId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.shareService.revoke(userId, layoutId, shareId)
    if (!result.ok) {
      return result
    }
    const body: ShareLinkView = shareLinkToWire(ctx.deps, route.context, result.value)
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/layouts/:id/shares', { auth: 'user' })
  async sharesGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const layoutId = route.pathId('id')
    if (layoutId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.shareService.list(userId, layoutId)
    if (!result.ok) {
      return result
    }
    return ok(
      jsonResponse(200, {
        data: result.value.map((record) => shareLinkToWire(ctx.deps, route.context, record)),
      }),
    )
  }

  @Put('/api/v1/layouts/:id/share-snapshot', { auth: 'user', bodyLimit: MAX_SNAPSHOT_BODY_BYTES })
  async shareSnapshotPut(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const layoutId = route.pathId('id')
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
          'Invalid Snapshot',
          'The snapshot does not match the share snapshot contract.',
        ),
      )
    }
    const result = await ctx.deps.shareService.publish(userId, layoutId, parsed.data)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, { publishedAt: result.value.publishedAt }))
  }

  // Share management is session-only, like layout deletion: an API
  // token that can read a layout must not be able to publish it to the
  // open web.
  @Post('/api/v1/layouts/:id/shares', { auth: 'user' })
  async sharesPost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const layoutId = route.pathId('id')
    if (layoutId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.shareService.create(userId, layoutId)
    if (!result.ok) {
      return result
    }
    const body: ShareLinkView = shareLinkToWire(
      ctx.deps,
      route.context,
      result.value.record,
      result.value.token,
    )
    return ok(jsonResponse(201, body))
  }
}
