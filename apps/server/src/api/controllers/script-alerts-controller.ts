import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import {
  createScriptAlertRequestSchema,
  updateAlertRequestSchema,
} from '@dachart/shared/api-types.js'
import { type ScriptAlertListResponse } from '@dachart/shared/script-alert-list-response.type.js'
import { type ScriptAlertTriggerListResponse } from '@dachart/shared/script-alert-trigger-list-response.type.js'
import { CRYPTO_TIMEFRAMES } from '@dachart/shared/candle-helpers.js'
import { SYMBOL_ID_PATTERN } from '@dachart/shared/candle-schemas.js'
import { type ScriptAlertConditionsResponse } from '@dachart/shared/script-alert-conditions-response.interface.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import { readPathId } from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Patch } from '../routing/patch.js'
import { Post } from '../routing/post.js'
import { pageToWire, scriptAlertToWire, scriptAlertTriggerToWire } from '../wire-mappers.js'

export class ScriptAlertsController {
  // The registrar mounts literal segments before parameter ones, so
  // this path wins over /api/v1/script-alerts/:id even though the route
  // files are discovered alphabetically.
  @Get('/api/v1/script-alerts/conditions', { auth: 'user' })
  async conditionsGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const c = route.context
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const scriptId = readPathId(c.req.query('scriptId'))
    const symbolId = c.req.query('symbolId') ?? ''
    const timeframe = c.req.query('timeframe') ?? ''
    if (scriptId === undefined || !SYMBOL_ID_PATTERN.test(symbolId)) {
      return err(
        new HttpProblem(
          400,
          'Invalid Query',
          'Expected a numeric scriptId and a valid symbolId query parameter.',
        ),
      )
    }
    if (!CRYPTO_TIMEFRAMES.includes(timeframe)) {
      return err(
        new HttpProblem(
          400,
          'Invalid Timeframe',
          `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(', ')}.`,
        ),
      )
    }
    const result = await ctx.deps.scriptAlertService.enumerateConditions(
      userId,
      scriptId,
      symbolId,
      timeframe,
    )
    if (!result.ok) {
      return result
    }
    const body: ScriptAlertConditionsResponse = { conditions: result.value }
    return ok(jsonResponse(200, body))
  }

  @Delete('/api/v1/script-alerts/:id', { auth: 'user' })
  async scriptAlertDelete(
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
    const result = await ctx.deps.scriptAlertService.remove(userId, alertId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  @Patch('/api/v1/script-alerts/:id', { auth: 'user' })
  async scriptAlertPatch(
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
    const result = await ctx.deps.scriptAlertService.setActive(userId, alertId, parsed.data.active)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, scriptAlertToWire(result.value)))
  }

  @Get('/api/v1/script-alerts', { auth: 'caller' })
  async scriptAlertsGet(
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
    const listPage = await ctx.deps.scriptAlertService.list(userId, page)
    const body: ScriptAlertListResponse = pageToWire(listPage, scriptAlertToWire)
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/script-alerts', { auth: 'user' })
  async scriptAlertsPost(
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
    const parsed = createScriptAlertRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Body',
          'Expected a JSON object with a valid scriptId, symbolId, timeframe and conditionTitle.',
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
    const result = await ctx.deps.scriptAlertService.create(userId, {
      scriptId: Number(parsed.data.scriptId),
      symbolId: parsed.data.symbolId,
      timeframe: parsed.data.timeframe,
      conditionTitle: parsed.data.conditionTitle,
    })
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, scriptAlertToWire(result.value)))
  }

  @Get('/api/v1/script-alerts/:id/triggers', { auth: 'caller' })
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
    const { userId } = caller
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const result = await ctx.deps.scriptAlertService.listTriggers(userId, alertId, page)
    if (!result.ok) {
      return result
    }
    const body: ScriptAlertTriggerListResponse = pageToWire(result.value, scriptAlertTriggerToWire)
    return ok(jsonResponse(200, body))
  }
}
