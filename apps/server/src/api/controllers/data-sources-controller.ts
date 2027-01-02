import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type DataSourceTestResultView } from '@dachart/shared/data-source-test-result-view.interface.js'
import { type DataSourceView } from '@dachart/shared/data-source-view.interface.js'
import { saveDataSourceCredentialRequestSchema } from '@dachart/shared/results.js'
import { parseCandleSource } from '@dachart/shared/candle-helpers.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'
import { Put } from '../routing/put.js'

// Datasource connections are session-only, like API-token management:
// an API token can chart through a connected source later, but it can
// never read, replace or delete the credential itself -- and no route
// here ever returns one: reads carry the masked view only.
export class DataSourcesController {
  @Get('/api/v1/data-sources', { auth: 'user' })
  async dataSourcesGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const body: readonly DataSourceView[] = await ctx.deps.dataSourceConnectionService.list(
      userIdResult.value,
    )
    return ok(jsonResponse(200, body))
  }

  @Put('/api/v1/data-sources/:source/credential', { auth: 'user' })
  async dataSourceCredentialPut(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const source = parseCandleSource(route.context.req.param('source'))
    if (source === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const parsed = saveDataSourceCredentialRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Body',
          'Expected a JSON object with a values map of credential fields.',
        ),
      )
    }
    const result = await ctx.deps.dataSourceConnectionService.save(
      userIdResult.value,
      source,
      parsed.data.values,
    )
    if (!result.ok) {
      return result
    }
    const body: DataSourceView = result.value
    return ok(jsonResponse(200, body))
  }

  @Delete('/api/v1/data-sources/:source/credential', { auth: 'user' })
  async dataSourceCredentialDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const source = parseCandleSource(route.context.req.param('source'))
    if (source === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const result = await ctx.deps.dataSourceConnectionService.disconnect(userIdResult.value, source)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  @Post('/api/v1/data-sources/:source/test', { auth: 'user' })
  async dataSourceTestPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const source = parseCandleSource(route.context.req.param('source'))
    if (source === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const result = await ctx.deps.dataSourceConnectionService.testConnection(
      userIdResult.value,
      source,
    )
    if (!result.ok) {
      return result
    }
    const body: DataSourceTestResultView = result.value
    return ok(jsonResponse(200, body))
  }
}
