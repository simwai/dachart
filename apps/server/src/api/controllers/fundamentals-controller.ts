import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { type StockFundamentalsResponse } from '@dachart/shared/stock-fundamentals-response.interface.js'
import { type StockOwnershipResponse } from '@dachart/shared/stock-ownership-response.interface.js'
import { type StockScoreResponse } from '@dachart/shared/stock-score-response.interface.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse } from '../http-problem.js'
import { readSymbolId } from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Get } from '../routing/get.js'

export class FundamentalsController {
  // Fundamentals are the same class of public upstream data as the
  // stock candles, so this route answers guests as well.
  @Get('/api/v1/fundamentals/stock', { auth: 'public' })
  async stockGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const c = route.context
    const guestResult = await route.optionalUserId()
    if (!guestResult.ok) {
      return guestResult
    }
    const symbolIdResult = readSymbolId(c)
    if (!symbolIdResult.ok) {
      return symbolIdResult
    }
    const symbolId = symbolIdResult.value
    const result = await ctx.deps.stockFundamentalsService.fundamentals(symbolId)
    if (!result.ok) {
      return err(
        new HttpProblem(502, 'Upstream Unavailable', 'The stock data source did not answer.'),
      )
    }
    const body: StockFundamentalsResponse = result.value
    return ok(jsonResponse(200, body))
  }

  // Insider and institutional data are the same class of public
  // upstream data as the fundamentals block, so this route answers
  // guests as well.
  @Get('/api/v1/fundamentals/stock-ownership', { auth: 'public' })
  async stockOwnershipGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const c = route.context
    const guestResult = await route.optionalUserId()
    if (!guestResult.ok) {
      return guestResult
    }
    const symbolIdResult = readSymbolId(c)
    if (!symbolIdResult.ok) {
      return symbolIdResult
    }
    const symbolId = symbolIdResult.value
    const result = await ctx.deps.stockOwnershipService.ownership(symbolId)
    if (!result.ok) {
      return err(
        new HttpProblem(502, 'Upstream Unavailable', 'The stock data source did not answer.'),
      )
    }
    const body: StockOwnershipResponse = result.value
    return ok(jsonResponse(200, body))
  }

  // The score is computed from the same class of public upstream
  // data as the fundamentals block, so it answers guests as well.
  @Get('/api/v1/fundamentals/stock-score', { auth: 'public' })
  async stockScoreGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const c = route.context
    const guestResult = await route.optionalUserId()
    if (!guestResult.ok) {
      return guestResult
    }
    const symbolIdResult = readSymbolId(c)
    if (!symbolIdResult.ok) {
      return symbolIdResult
    }
    const symbolId = symbolIdResult.value
    const result = await ctx.deps.stockScoreService.score(symbolId)
    if (!result.ok) {
      return err(
        new HttpProblem(502, 'Upstream Unavailable', 'The stock data source did not answer.'),
      )
    }
    const body: StockScoreResponse = result.value
    return ok(jsonResponse(200, body))
  }
}
