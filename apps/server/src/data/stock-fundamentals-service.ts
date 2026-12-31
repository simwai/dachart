// Fundamentals move slowly -- an earnings date with the calendar, a
// market cap with the trading day -- so a quarter-hour cache turns
// symbol switching into map reads and only a cold symbol pays the
// upstream call. Failures are never cached: a transient outage must
// not pin a symbol to "unavailable" for the whole TTL, and a retry
// an hour later is a worse answer than a retry on the next view.
import { inject, injectable } from 'tsyringe'
import { NOW_MS, YAHOO_ADAPTER } from '../composition-tokens.js'
import { ok, type Result } from 'super-result'

import { type StockFundamentalsData } from '@dachart/shared/stock-fundamentals-data.js'
import { type StockFundamentalsResponse } from '@dachart/shared/stock-fundamentals-response.js'

import { type StockFundamentalsSource } from './stock-fundamentals-source.js'

const CACHE_TTL_MS = 15 * 60 * 1000

@injectable()
export class StockFundamentalsService {
  private readonly _source: StockFundamentalsSource
  private readonly _nowMs: () => number
  private readonly _cache = new Map<string, StockFundamentalsResponse>()
  private readonly _inFlight = new Map<string, Promise<Result<StockFundamentalsResponse, Error>>>()

  constructor(
    @inject(YAHOO_ADAPTER) source: StockFundamentalsSource,
    @inject(NOW_MS) nowMs: () => number = Date.now,
  ) {
    this._source = source
    this._nowMs = nowMs
  }

  async fundamentals(symbolId: string): Promise<Result<StockFundamentalsResponse, Error>> {
    const cached = this._cache.get(symbolId)
    if (cached !== undefined && this._nowMs() - Date.parse(cached.fetchedAt) < CACHE_TTL_MS) {
      return ok(cached)
    }
    // One upstream call per symbol at a time: a user flipping between
    // two tickers must not stack a second request behind the first.
    const pending = this._inFlight.get(symbolId)
    if (pending !== undefined) {
      return pending
    }
    const request = this._fetch(symbolId)
    this._inFlight.set(symbolId, request)
    try {
      return await request
    } finally {
      this._inFlight.delete(symbolId)
    }
  }

  private async _fetch(symbolId: string): Promise<Result<StockFundamentalsResponse, Error>> {
    const result = await this._source.fetchFundamentals(symbolId)
    if (!result.ok) {
      return result
    }
    const response: StockFundamentalsResponse = {
      ...result.value,
      symbolId,
      source: 'yahoo',
      fetchedAt: new Date(this._nowMs()).toISOString(),
    }
    this._cache.set(symbolId, response)
    return ok(response)
  }
}
