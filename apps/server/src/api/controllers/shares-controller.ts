import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { parseCandleSource } from '@dachart/shared/candle-helpers.js'
import { type CandleSeriesResponse } from '@dachart/shared/candle-series-response.interface.js'
import { type ShareView } from '@dachart/shared/share-view.interface.js'
import { shareTokenSchema } from '@dachart/shared/share.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse } from '../http-problem.js'
import { readSymbolId } from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Get } from '../routing/get.js'
import { shareNotFound } from '../wire-mappers.js'

export class SharesController {
  @Get('/api/v1/shares/:token/candles', { auth: 'public' })
  async candlesGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const c = route.context
    const token = shareTokenSchema.safeParse(c.req.param('token'))
    if (!token.success) {
      return err(shareNotFound())
    }
    const panes = await ctx.deps.shareService.resolvePanes(token.data)
    if (panes === undefined) {
      return err(shareNotFound())
    }
    const symbolIdResult = readSymbolId(c)
    if (!symbolIdResult.ok) {
      return symbolIdResult
    }
    const symbolId = symbolIdResult.value
    const sourceRaw = c.req.query('source')
    const timeframe = c.req.query('timeframe') ?? ''
    // A share token reads candles for its own layout's panes only:
    // the public route must not become an unauthenticated candle API
    // for arbitrary symbols.
    const pane = panes.find(
      (entry) =>
        entry.symbolId === symbolId &&
        entry.timeframe === timeframe &&
        (sourceRaw === undefined || entry.source === sourceRaw),
    )
    if (pane === undefined) {
      return err(shareNotFound())
    }
    const limitRaw = Number(c.req.query('limit') ?? '500')
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500
    if (pane.source === 'yahoo') {
      const result = await ctx.deps.candleStore.stockHistory(symbolId, timeframe, limit)
      if (!result.ok) {
        return err(
          new HttpProblem(502, 'Upstream Unavailable', 'The stock data source did not answer.'),
        )
      }
      const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
      return ok(jsonResponse(200, body))
    }
    const source = parseCandleSource(pane.source)
    if (source === undefined || source === 'yahoo') {
      return err(shareNotFound())
    }
    const result = await ctx.deps.candleStore.cryptoHistory(symbolId, timeframe, limit, source)
    if (!result.ok) {
      return err(
        new HttpProblem(502, 'Upstream Unavailable', 'The crypto data source did not answer.'),
      )
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
    return ok(jsonResponse(200, body))
  }

  // The public share surface: the token is the whole credential, and
  // the responses are built from the published snapshot only, so no
  // layout state (and with it no script source) can appear here.
  @Get('/api/v1/shares/:token', { auth: 'public' })
  async shareGet(ctx: RouteContext, route: RouteRequest): Promise<Result<Response, HttpProblem>> {
    const token = shareTokenSchema.safeParse(route.context.req.param('token'))
    if (!token.success) {
      return err(shareNotFound())
    }
    const resolved = await ctx.deps.shareService.resolve(token.data)
    if (resolved === undefined) {
      return err(shareNotFound())
    }
    const body: ShareView = resolved
    return ok(jsonResponse(200, body))
  }
}
