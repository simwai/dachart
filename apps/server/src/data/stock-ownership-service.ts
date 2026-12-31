// Insider filings and institutional holdings move with the filing
// calendar, not the trading day, so the service keeps the
// fundamentals block's rules verbatim: a quarter-hour cache, one
// upstream retrieval per symbol at a time, and failures never
// cached. The service also owns the two reductions the panel prints:
// the listed transactions stop at the ten most recent, while the
// six-month net read counts the full returned set.
import { inject, injectable } from "tsyringe"
import { NOW_MS, YAHOO_ADAPTER } from "../composition-tokens.js"
import { ok, type Result } from "super-result"

import { type StockOwnershipData } from "@dachart/shared/stock-ownership-data.js"
import { type StockOwnershipResponse } from "@dachart/shared/stock-ownership-response.js"

import { summariseInsiderNet } from "@dachart/shared/stock-ownership.js"

import { type StockOwnershipSource } from "./stock-ownership-source.js"

const CACHE_TTL_MS = 15 * 60 * 1000

const LISTED_TRANSACTIONS = 10

@injectable()
export class StockOwnershipService {
  private readonly _source: StockOwnershipSource
  private readonly _nowMs: () => number
  private readonly _cache = new Map<string, StockOwnershipResponse>()
  private readonly _inFlight = new Map<string, Promise<Result<StockOwnershipResponse, Error>>>()

  constructor(
    @inject(YAHOO_ADAPTER) source: StockOwnershipSource,
    @inject(NOW_MS) nowMs: () => number = Date.now,
  ) {
    this._source = source
    this._nowMs = nowMs
  }

  async ownership(symbolId: string): Promise<Result<StockOwnershipResponse, Error>> {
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

  private async _fetch(symbolId: string): Promise<Result<StockOwnershipResponse, Error>> {
    const result = await this._source.fetchOwnership(symbolId)
    if (!result.ok) {
      return result
    }
    const data = result.value
    const nowMs = this._nowMs()
    // The block's as-of is the newest filing date among the rows it
    // prints -- never the retrieval date, which would dress
    // quarterly data up as current.
    const holdersReportDate = data.institutionalHolders.reduce<string | null>(
      (newest, holder) =>
        newest === null || holder.reportDate > newest ? holder.reportDate : newest,
      null,
    )
    const response: StockOwnershipResponse = {
      symbolId,
      source: "yahoo",
      fetchedAt: new Date(nowMs).toISOString(),
      currency: data.currency,
      insiderTransactions: data.insiderTransactions.slice(0, LISTED_TRANSACTIONS),
      insiderNet: summariseInsiderNet(data.insiderTransactions, nowMs),
      institutionalHolders: data.institutionalHolders,
      holdersReportDate,
      institutionsPercentHeld: data.institutionsPercentHeld,
      institutionsCount: data.institutionsCount,
    }
    this._cache.set(symbolId, response)
    return ok(response)
  }
}
