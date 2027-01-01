import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type ParamSetRunView } from '@dachart/shared/param-set-run-view.interface.js'
import { type ParamSetView } from '@dachart/shared/param-set-view.interface.js'
import { type ParamSetsResponse } from '@dachart/shared/param-sets-response.interface.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import {
  MAX_PARAM_SET_BODY_BYTES,
  readRenameParamSetRequest,
  readSaveNamedParamSetRequest,
  readSaveParamRunRequest,
} from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Patch } from '../routing/patch.js'
import { Post } from '../routing/post.js'
import { paramSetRunToWire, paramSetToWire } from '../wire-mappers.js'

/**
 * Parameter sets are account state, session-only like layouts:
 * an API token that can read a script must not be able to seed
 * or rewrite the owner's optimisation history, so every route
 * here requires a user session, never a caller token.
 */
export class ParamSetsController {
  @Get('/api/v1/param-sets', { auth: 'user' })
  async paramSetsGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const scriptKey = route.context.req.query('scriptKey')
    if (scriptKey === undefined || scriptKey.length === 0 || scriptKey.length > 128) {
      return err(
        new HttpProblem(
          400,
          'Invalid Script Key',
          'Query parameter scriptKey must name the script (1 to 128 characters).',
        ),
      )
    }
    const result = await ctx.deps.paramSetService.listForScript(userId, scriptKey)
    const body: ParamSetsResponse = {
      runs: result.runs.map(paramSetRunToWire),
      sets: result.sets.map(paramSetToWire),
    }
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/param-sets/runs', { auth: 'user', bodyLimit: MAX_PARAM_SET_BODY_BYTES })
  async paramRunPost(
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
    const requestResult = readSaveParamRunRequest(bodyResult.value)
    if (!requestResult.ok) {
      return requestResult
    }
    const result = await ctx.deps.paramSetService.recordRun(userId, requestResult.value)
    const body: ParamSetRunView = paramSetRunToWire(result.record)
    // A re-uploaded run is not a creation: 200 with the stored
    // entry, so a syncing client can tell the two apart.
    return ok(jsonResponse(result.created ? 201 : 200, body))
  }

  @Post('/api/v1/param-sets/sets', { auth: 'user', bodyLimit: MAX_PARAM_SET_BODY_BYTES })
  async paramSetPost(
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
    const requestResult = readSaveNamedParamSetRequest(bodyResult.value)
    if (!requestResult.ok) {
      return requestResult
    }
    const result = await ctx.deps.paramSetService.createNamed(userId, requestResult.value)
    if (!result.ok) {
      return result
    }
    const body: ParamSetView = paramSetToWire(result.value)
    return ok(jsonResponse(201, body))
  }

  @Patch('/api/v1/param-sets/sets/:id', { auth: 'user', bodyLimit: MAX_PARAM_SET_BODY_BYTES })
  async paramSetPatch(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const setId = route.pathId('id')
    if (setId === undefined) {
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
    const requestResult = readRenameParamSetRequest(bodyResult.value)
    if (!requestResult.ok) {
      return requestResult
    }
    const result = await ctx.deps.paramSetService.rename(userId, setId, requestResult.value.name)
    if (!result.ok) {
      return result
    }
    const body: ParamSetView = paramSetToWire(result.value)
    return ok(jsonResponse(200, body))
  }

  @Delete('/api/v1/param-sets/sets/:id', { auth: 'user' })
  async paramSetDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const setId = route.pathId('id')
    if (setId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.paramSetService.remove(userId, setId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }
}
