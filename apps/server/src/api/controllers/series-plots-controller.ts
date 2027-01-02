import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { pushSeriesRequestSchema } from '@dachart/shared/results.js'
import { type SeriesPlotView } from '@dachart/shared/series-plot-view.interface.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse, notFoundProblem } from '../http-problem.js'
import { MAX_SERIES_BODY_BYTES } from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Get } from '../routing/get.js'
import { Post } from '../routing/post.js'
import { pageToWire } from '../wire-mappers.js'

export class SeriesPlotsController {
  @Get('/api/v1/series-plots/:id', { auth: 'caller' })
  async seriesPlotGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const plotId = route.pathId('id')
    if (plotId === undefined) {
      return err(notFoundProblem(route.context))
    }
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const result = await ctx.deps.seriesPlotService.get(userId, plotId)
    if (!result.ok) {
      return result
    }
    const body: SeriesPlotView = result.value
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/series-plots', { auth: 'caller' })
  async seriesPlotsGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const c = route.context
    const callerResult = await route.caller()
    if (!callerResult.ok) {
      return callerResult
    }
    const caller = callerResult.value
    const { userId } = caller
    const resultIdRaw = c.req.query('resultId')
    let resultId: number | undefined
    if (resultIdRaw !== undefined && resultIdRaw !== '') {
      const parsedId = Number(resultIdRaw)
      if (!Number.isInteger(parsedId) || parsedId < 1) {
        return err(
          new HttpProblem(400, 'Invalid Result Id', 'Query parameter resultId is invalid.'),
        )
      }
      resultId = parsedId
    }
    const pageResult = route.page()
    if (!pageResult.ok) {
      return pageResult
    }
    const page = pageResult.value
    const servicePage = await ctx.deps.seriesPlotService.list(userId, page, resultId)
    return ok(
      jsonResponse(
        200,
        pageToWire(servicePage, (item: SeriesPlotView) => item),
      ),
    )
  }

  @Post('/api/v1/series-plots', { auth: 'caller', bodyLimit: MAX_SERIES_BODY_BYTES })
  async seriesPlotsPost(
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
    const parsed = pushSeriesRequestSchema.safeParse(body)
    if (!parsed.success) {
      return err(
        new HttpProblem(400, 'Invalid Series Plot', 'The plot does not match the series contract.'),
      )
    }
    const result = await ctx.deps.seriesPlotService.create(userId, parsed.data)
    if (!result.ok) {
      return result
    }
    const view: SeriesPlotView = result.value
    return ok(jsonResponse(201, view))
  }
}
