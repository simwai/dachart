import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type ResultDetailView } from '@dachart/shared/result-detail-view.interface.js'
import { type ResultSummaryView } from '@dachart/shared/result-summary-view.interface.js'
import { pushResultRequestSchema } from '@dachart/shared/results.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import { MAX_RESULT_BODY_BYTES } from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Delete } from '../routing/delete.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'
import { pageToWire } from '../wire-mappers.js'

export class ResultsController {
  // Deleting a result is a UI act: the MCP credential that wrote it
  // cannot remove it, so a compromised token cannot erase evidence.
  @Delete('/api/v1/results/:id', { auth: 'user' })
  async resultDelete(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const resultId = route.pathId('id')
    if (resultId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const userIdResult = await route.userId()
    if (!userIdResult.ok) {
      return userIdResult
    }
    const userId = userIdResult.value
    const result = await ctx.deps.resultService.remove(userId, resultId)
    if (!result.ok) {
      return result
    }
    return ok(new Response(null, { status: 204 }))
  }

  @Get('/api/v1/results/:id', { auth: 'caller' })
  async resultGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const resultId = route.pathId('id')
    if (resultId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const result = await ctx.deps.resultService.get(userId, resultId)
    if (!result.ok) {
      return result
    }
    const body: ResultDetailView = result.value
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/results', { auth: 'caller' })
  async resultsGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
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
    const servicePage = await ctx.deps.resultService.list(userId, page)
    return ok(
      jsonResponse(
        200,
        pageToWire(servicePage, (item: ResultSummaryView) => item),
      ),
    )
  }

  @Post('/api/v1/results', { auth: 'caller', bodyLimit: MAX_RESULT_BODY_BYTES })
  async resultsPost(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const bodyResult = await route.jsonBody()
    if (!bodyResult.ok) {
      return bodyResult
    }
    const body = bodyResult.value
    const parsed = pushResultRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(
          400,
          'Invalid Result Package',
          'The package does not match the result contract (fidelityLabel and fillModel are required).',
        ),
      )
    }
    const result = await ctx.deps.resultService.create(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const responseBody: ResultDetailView = result.value
    return ok(jsonResponse(201, responseBody))
  }
}
