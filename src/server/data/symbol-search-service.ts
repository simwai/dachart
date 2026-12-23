// One source failing degrades the result to the other source's hits; only
// both failing is an error, so a Yahoo outage never hides crypto symbols.
import { err, ok, type Result } from "super-result"

import type { SymbolHit } from "../../shared/api-types.js"
import type { MarketDataAdapter } from "./market-data-adapter.js"

const MAX_RESULTS = 20
// Yahoo's own search was capped at 10 quotes before the shared adapter
// contract made the limit a caller argument; keeping that cap keeps the
// merged result set identical, because stock hits fill whatever room the
// crypto hits leave under MAX_RESULTS.
const YAHOO_SEARCH_LIMIT = 10

export class SymbolSearchService {
  private readonly _bybit: MarketDataAdapter
  private readonly _yahoo: MarketDataAdapter

  constructor(bybit: MarketDataAdapter, yahoo: MarketDataAdapter) {
    this._bybit = bybit
    this._yahoo = yahoo
  }

  async search(query: string): Promise<Result<readonly SymbolHit[], Error>> {
    const [crypto, stocks] = await Promise.all([
      this._bybit.searchSymbols(query, MAX_RESULTS),
      this._yahoo.searchSymbols(query, YAHOO_SEARCH_LIMIT),
    ])
    if (!crypto.ok && !stocks.ok) {
      return err(new Error("both symbol sources failed"))
    }
    const merged: SymbolHit[] = []
    if (crypto.ok) {
      merged.push(...crypto.value)
    }
    if (stocks.ok) {
      merged.push(...stocks.value)
    }
    return ok(merged.slice(0, MAX_RESULTS))
  }
}
