import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type ScriptListResponse } from '@dachart/shared/script-list-response.type.js'
import { type ScriptAccessResponse } from '@dachart/shared/script-access-response.interface.js'
import { type ScriptGrantView } from '@dachart/shared/script-grant-view.interface.js'
import { createScriptGrantRequestSchema } from '@dachart/shared/share.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import { MAX_SCRIPT_BODY_BYTES, readSaveScriptRequest } from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'
import { Put } from '../routing/put.js'
import { pageToWire, scriptToWire } from '../wire-mappers.js'

export class ScriptsController {
  // The one question every surface that could hand a script to an
  // account asks first; the answer never includes the source itself.
  @Get('/api/v1/scripts/:id/access', { auth: 'caller' })
  async accessGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const scriptId = route.pathId('id')
    if (scriptId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const level = await ctx.deps.scriptGrantService.accessLevel(scriptId, userId)
    const body: ScriptAccessResponse = { level }
    return ok(jsonResponse(200, body))
  }

  @Delete('/api/v1/scripts/:id/grants/:grantId', { auth: 'user' })
  async grantDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const scriptId = route.pathId('id')
    const grantId = route.pathId('grantId')
    if (scriptId === undefined || grantId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.scriptGrantService.revoke(userId, scriptId, grantId)
    if (!result.ok) {
      return result
    }
    const body: ScriptGrantView = result.value
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/scripts/:id/grants', { auth: 'user' })
  async grantsGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const scriptId = route.pathId('id')
    if (scriptId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.scriptGrantService.list(userId, scriptId)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, { data: result.value }))
  }

  // Grant management is the owner's alone, session-only: a grant is a
  // credential decision, so an API token cannot mint one either.
  @Post('/api/v1/scripts/:id/grants', { auth: 'user' })
  async grantsPost(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const scriptId = route.pathId('id')
    if (scriptId === undefined) {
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
    const parsed = createScriptGrantRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Body',
          'Expected a JSON object with a grantee email and a level of usage or source.',
        ),
      )
    }
    const result = await ctx.deps.scriptGrantService.grant(
      userId,
      scriptId,
      parsed.data.granteeEmail,
      parsed.data.level,
    )
    if (!result.ok) {
      return result
    }
    const view: ScriptGrantView = result.value
    return ok(jsonResponse(201, view))
  }

  @Get('/api/v1/scripts/:id', { auth: 'user' })
  async scriptGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const scriptId = route.pathId('id')
    if (scriptId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.scriptService.getById(userId, scriptId)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, scriptToWire(result.value)))
  }

  @Delete('/api/v1/scripts/:id', { auth: 'user' })
  async scriptDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const scriptId = route.pathId('id')
    if (scriptId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.scriptService.remove(userId, scriptId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  @Put('/api/v1/scripts/:id', { auth: 'user', bodyLimit: MAX_SCRIPT_BODY_BYTES })
  async scriptPut(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const scriptId = route.pathId('id')
    if (scriptId === undefined) {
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
    const requestResult = readSaveScriptRequest(body)
    if (!requestResult.ok) {
      return requestResult
    }
    const request = requestResult.value
    const result = await ctx.deps.scriptService.update(
      userId,
      scriptId,
      request.name,
      request.source,
    )
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(200, scriptToWire(result.value)))
  }

  @Get('/api/v1/scripts', { auth: 'caller' })
  async scriptsGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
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
    const listPage = await ctx.deps.scriptService.list(userId, page)
    const body: ScriptListResponse = pageToWire(listPage, scriptToWire)
    return ok(jsonResponse(200, body))
  }

  @Post('/api/v1/scripts', { auth: 'user', bodyLimit: MAX_SCRIPT_BODY_BYTES })
  async scriptsPost(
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
    const requestResult = readSaveScriptRequest(body)
    if (!requestResult.ok) {
      return requestResult
    }
    const request = requestResult.value
    const result = await ctx.deps.scriptService.create(userId, request.name, request.source)
    if (!result.ok) {
      return result
    }
    return ok(jsonResponse(201, scriptToWire(result.value)))
  }
}
