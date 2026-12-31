// The score's inputs move as slowly as the fundamentals block's --
// the underlying ratios change with the filings, not with the
// trading day -- so the service keeps the block's rules verbatim: a
// quarter-hour cache, one upstream retrieval per symbol at a time,
// and failures never cached. The scoring itself is the pure engine
// in shared/stock-score; this service only fetches, computes and
// stamps.
import { inject, injectable } from "tsyringe"
import { NOW_MS, YAHOO_ADAPTER } from "../composition-tokens.js"
import { ok, type Result } from "super-result"

import { type StockScoreInputs } from "@dachart/shared/stock-score-inputs.js"
import { type StockScoreResponse } from "@dachart/shared/stock-score-response.js"

import { computeStockScore } from "@dachart/shared/stock-score.js"

import { type StockScoreSource } from "./stock-score-source.js"

const CACHE_TTL_MS = 15 * 60 * 1000

@injectable()
export class StockScoreService {
  private readonly _source: StockScoreSource
  private readonly _nowMs: () => number
  private readonly _cache = new Map<string, StockScoreResponse>()
  private readonly _inFlight = new Map<string, Promise<Result<StockScoreResponse, Error>>>()

  constructor(
    @inject(YAHOO_ADAPTER) source: StockScoreSource,
    @inject(NOW_MS) nowMs: () => number = Date.now,
  ) {
    this._source = source
    this._nowMs = nowMs
  }

  async score(symbolId: string): Promise<Result<StockScoreResponse, Error>> {
    const cached = this._cache.get(symbolId)
    if (cached !== undefined && this._nowMs() - Date.parse(cached.fetchedAt) < CACHE_TTL_MS) {
      return ok(cached)
    }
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

  private async _fetch(symbolId: string): Promise<Result<StockScoreResponse, Error>> {
    const result = await this._source.fetchScoreInputs(symbolId)
    if (!result.ok) {
      return result
    }
    const computed = computeStockScore(result.value)
    const response: StockScoreResponse = {
      symbolId,
      source: "yahoo",
      fetchedAt: new Date(this._nowMs()).toISOString(),
      currency: result.value.currency,
      price: result.value.price,
      score: computed.score,
      analyst: computed.analyst,
      modelValue: computed.modelValue,
    }
    this._cache.set(symbolId, response)
    return ok(response)
  }
}
