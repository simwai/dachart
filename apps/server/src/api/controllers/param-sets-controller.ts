import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type CommunityBestView } from '@dachart/shared/community-best-view.interface.js'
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
import { communityBestToWire, paramSetRunToWire, paramSetToWire } from '../wire-mappers.js'

/**
 * Parameter sets are account state, session-only like layouts:
 * an API token that can read a script must not be able to seed
 * or rewrite the owner's optimisation history, so every route
 * here requires a user session, never a caller token. The one
 * exception is the Community Best read (communityBestGet below):
 * it serves no account state at all, and its readers are guests.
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
      runs: result.runs.map((run) => paramSetRunToWire(run)),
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
    // A freshly stored run challenges for the Community Best title
    // of its key; a re-uploaded run already had its fight and does
    // not get a second one. The outcome rides on the response so
    // the client can tell the runner what happened.
    const communityOutcome = result.created
      ? await ctx.deps.communityBestService.challenge(userId, requestResult.value)
      : 'none'
    const body: ParamSetRunView = paramSetRunToWire(result.record, communityOutcome)
    // A re-uploaded run is not a creation: 200 with the stored
    // entry, so a syncing client can tell the two apart.
    return ok(jsonResponse(result.created ? 201 : 200, body))
  }

  /**
   * The Community Best read path: deliberately public (the routing
   * table's word for the design's auth:'none'), because the readers
   * this feature exists for are first-time visitors who have no
   * account yet. The answer carries no personal data — a champion
   * is anonymous by design — so the session rule of the other
   * param-set routes does not apply here.
   */
  @Get('/api/v1/param-sets/community-best', { auth: 'public' })
  async communityBestGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const query = route.context.req.query()
    const fields: readonly (readonly [string, string | undefined, number])[] = [
      ['scriptKey', query['scriptKey'], 128],
      ['exchange', query['exchange'], 32],
      ['symbolId', query['symbolId'], 64],
      ['timeframe', query['timeframe'], 16],
    ]
    for (const [name, value, maxLength] of fields) {
      if (value === undefined || value.length === 0 || value.length > maxLength) {
        return err(
          new HttpProblem(
            400,
            'Invalid Community Best Key',
            `Query parameter ${name} must be 1 to ${maxLength} characters.`,
          ),
        )
      }
    }
    const champion = await ctx.deps.communityBestService.getChampion(
      query['scriptKey'] as string,
      query['exchange'] as string,
      query['symbolId'] as string,
      query['timeframe'] as string,
    )
    if (!champion) {
      return err(
        new HttpProblem(
          404,
          'Community Best Not Found',
          'No champion holds this key (yet, or any longer).',
        ),
      )
    }
    const body: CommunityBestView = communityBestToWire(champion)
    return ok(jsonResponse(200, body))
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
