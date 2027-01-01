import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { parseCandleSource } from '@dachart/shared/candle-helpers.js'
import { type SymbolSearchResponse } from '@dachart/shared/symbol-search-response.interface.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse } from '../http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Get } from '../routing/get.js'

export class SymbolsController {
  @Get('/api/v1/symbols/search', { auth: 'public' })
  async searchGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const c = route.context
    const optionalUserIdResult = await route.optionalUserId()
    if (!optionalUserIdResult.ok) {
      return optionalUserIdResult
    }
    const query = (c.req.query('q') ?? '').trim()
    if (query.length < 1 || query.length > 32) {
      return err(
        new HttpProblem(400, 'Invalid Query', 'Query parameter q must be 1 to 32 characters.'),
      )
    }
    // The caller's current source is a ranking hint only (its hits lead
    // their match tier), so an unparseable value is ignored rather
    // than failing a search that would otherwise work.
    const preferred = parseCandleSource(c.req.query('source'))
    const result = await ctx.deps.symbolSearchService.search(
      query,
      preferred,
      optionalUserIdResult.value,
    )
    if (!result.ok) {
      return err(new HttpProblem(502, 'Upstream Unavailable', 'No symbol source answered.'))
    }
    const body: SymbolSearchResponse = { results: result.value }
    return ok(jsonResponse(200, body))
  }
}
