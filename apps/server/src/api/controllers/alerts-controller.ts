import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { createAlertRequestSchema, updateAlertRequestSchema } from '@dachart/shared/api-types.js'
import { type AlertListResponse } from '@dachart/shared/alert-list-response.type.js'
import { type AlertTriggerListResponse } from '@dachart/shared/alert-trigger-list-response.type.js'
import { CRYPTO_TIMEFRAMES } from '@dachart/shared/candle-helpers.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Patch } from '../routing/patch.js'
import { Post } from '../routing/post.js'
import { alertToWire, alertTriggerToWire, pageToWire } from '../wire-mappers.js'

export class AlertsController {
  @Delete('/api/v1/alerts/:id', { auth: 'user' })
  async alertDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const alertId = route.pathId('id')
    if (alertId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.alertService.remove(userId, alertId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  @Patch('/api/v1/alerts/:id', { auth: 'user' })
  async alertPatch(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const alertId = route.pathId('id')
    if (alertId === undefined) {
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
    const parsed = updateAlertRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(400, 'Invalid Body', 'Expected a JSON object with an active flag.'),
      )
    }
    const result = await ctx.deps.alertService.setActive(userId, alertId, parsed.data.active)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, alertToWire(result.value)))
  }

  @Get('/api/v1/alerts', { auth: 'caller' })
  async alertsGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const listPage = await ctx.deps.alertService.list(caller.userId, page)
    const body: AlertListResponse = pageToWire(listPage, alertToWire)
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/alerts', { auth: 'user' })
  async alertsPost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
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
    const parsed = createAlertRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Body',
          'Expected a JSON object with a valid symbolId, timeframe, condition and level.',
        ),
      )
    }
    if (!CRYPTO_TIMEFRAMES.includes(parsed.data.timeframe)) {
      return err(
        new HttpProblem(
          400,
          'Invalid Timeframe',
          `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(', ')}.`,
        ),
      )
    }
    const result = await ctx.deps.alertService.create(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, alertToWire(result.value)))
  }

  @Get('/api/v1/alerts/:id/triggers', { auth: 'caller' })
  async triggersGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const alertId = route.pathId('id')
    if (alertId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const result = await ctx.deps.alertService.listTriggers(caller.userId, alertId, page)
    if (!result.ok) {
      return result
    }
    const body: AlertTriggerListResponse = pageToWire(result.value, alertTriggerToWire)
    return ok(jsonResponse(200, body))
  }
}
