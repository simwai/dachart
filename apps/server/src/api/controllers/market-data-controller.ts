import { err, ok } from 'super-result'
import { type Result } from 'super-result'
import { CRYPTO_TIMEFRAMES, STOCK_TIMEFRAMES } from '@dachart/shared/candle-helpers.js'
import { type CandleSeriesResponse } from '@dachart/shared/candle-series-response.interface.js'
import { type FundingHistoryResponse } from '@dachart/shared/funding-history-response.interface.js'
import { HttpProblem } from '../../http/http-problem.js'
import { jsonResponse } from '../http-problem.js'
import { readCryptoSource, readFundingRange, readSymbolId } from '../request-readers.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'
import { Get } from '../routing/get.js'

export class MarketDataController {
  // Market data is public upstream data (exchange and Yahoo feeds)
  // and carries nothing user-bound, so these routes answer guests as
  // well: a present token must verify, an absent one just means the
  // caller charts without an account.
  @Get('/api/v1/candles/crypto', { auth: 'public' })
  async candlesCryptoGet(
    ctx: RouteContext,
    route: RouteRequest,
  ): Promise<Result<Response, HttpProblem>> {
    const c = route.context
    const guest = await route.optionalUserId()
    if (!guest.ok) {
      return guest
    }
    const symbolIdResult = readSymbolId(c)
    if (!symbolIdResult.ok) {
      return symbolIdResult
    }
    const symbolId = symbolIdResult.value
    const timeframe = c.req.query('timeframe') ?? '1h'
    if (!CRYPTO_TIMEFRAMES.includes(timeframe)) {
      return err(
        new HttpProblem(
          400,
          'Invalid Timeframe',
          `timeframe must be one of ${CRYPTO_TIMEFRAMES.join(', ')}.`,
        ),
      )
    }
    const limitRaw = Number(c.req.query('limit') ?? '500')
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500
    const sourceResult = readCryptoSource(c)
    if (!sourceResult.ok) {
      return sourceResult
    }
    const source = sourceResult.value
    const endRaw = c.req.query('end')
    let endMs: number | undefined
    if (endRaw !== undefined) {
      const parsedEnd = Number(endRaw)
      if (!Number.isInteger(parsedEnd) || parsedEnd <= 0) {
        return err(
          new HttpProblem(400, 'Invalid End', 'Query parameter end must be epoch milliseconds.'),
        )
      }
      endMs = parsedEnd
    }
    const result =
      endMs === undefined
        ? await ctx.deps.candleStore.cryptoHistory(symbolId, timeframe, limit, source, guest.value)
        : await ctx.deps.candleStore.cryptoHistoryBefore(
            symbolId,
            timeframe,
            limit,
            endMs,
            source,
            guest.value,
          )
    if (!result.ok) {
      return err(
        new HttpProblem(502, 'Upstream Unavailable', 'The crypto data source did not answer.'),
      )
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/funding/crypto', { auth: 'public' })
  async fundingCryptoGet(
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
    const rangeResult = readFundingRange(c)
    if (!rangeResult.ok) {
      return rangeResult
    }
    const { sinceMs, untilMs } = rangeResult.value
    const sourceResult = readCryptoSource(c)
    if (!sourceResult.ok) {
      return sourceResult
    }
    const source = sourceResult.value
    const result = await ctx.deps.fundingStore.history(symbolId, sinceMs, untilMs, source)
    if (!result.ok) {
      return err(
        new HttpProblem(502, 'Upstream Unavailable', 'The funding data source did not answer.'),
      )
    }
    const body: FundingHistoryResponse = { symbolId, points: result.value }
    return ok(jsonResponse(200, body))
  }

  @Get('/api/v1/candles/stock', { auth: 'public' })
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
    const timeframe = c.req.query('timeframe') ?? '1d'
    if (!STOCK_TIMEFRAMES.includes(timeframe)) {
      return err(
        new HttpProblem(
          400,
          'Invalid Timeframe',
          `timeframe must be one of ${STOCK_TIMEFRAMES.join(', ')} for stock symbols.`,
        ),
      )
    }
    const limitRaw = Number(c.req.query('limit') ?? '500')
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 1000 ? limitRaw : 500
    const endRaw = c.req.query('end')
    let endMs: number | undefined
    if (endRaw !== undefined) {
      const parsedEnd = Number(endRaw)
      if (!Number.isInteger(parsedEnd) || parsedEnd <= 0) {
        return err(
          new HttpProblem(400, 'Invalid End', 'Query parameter end must be epoch milliseconds.'),
        )
      }
      endMs = parsedEnd
    }
    const result =
      endMs === undefined
        ? await ctx.deps.candleStore.stockHistory(symbolId, timeframe, limit)
        : await ctx.deps.candleStore.stockHistoryBefore(symbolId, timeframe, limit, endMs)
    if (!result.ok) {
      return err(
        new HttpProblem(502, 'Upstream Unavailable', 'The stock data source did not answer.'),
      )
    }
    const body: CandleSeriesResponse = { symbolId, timeframe, candles: result.value }
    return ok(jsonResponse(200, body))
  }
}
