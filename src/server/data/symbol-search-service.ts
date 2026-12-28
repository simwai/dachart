// One source failing degrades the result to the other sources' hits;
// only every source failing is an error, so a single exchange outage
// never hides the remaining symbols.
import { err, ok, type Result } from "super-result"

import type { SymbolHit } from "../../shared/api-types.js"
import type { MarketDataAdapter } from "./market-data-adapter.js"

const MAX_RESULTS = 24
// Per-source caps keep any one exchange from filling the merged list
// alone: the native perp catalogue and each CCXT catalogue hold
// thousands of near-identical pairs for a broad query.
const BYBIT_SEARCH_LIMIT = 8
const CCXT_SEARCH_LIMIT = 3
const YAHOO_SEARCH_LIMIT = 6

export class SymbolSearchService {
  private readonly _bybit: MarketDataAdapter
  private readonly _yahoo: MarketDataAdapter
  private readonly _ccxt: readonly MarketDataAdapter[]

  constructor(
    bybit: MarketDataAdapter,
    yahoo: MarketDataAdapter,
    ccxtAdapters: readonly MarketDataAdapter[] = [],
  ) {
    this._bybit = bybit
    this._yahoo = yahoo
    this._ccxt = ccxtAdapters
  }

  async search(query: string): Promise<Result<readonly SymbolHit[], Error>> {
    const [bybit, yahoo, ...ccxt] = await Promise.all([
      this._bybit.searchSymbols(query, BYBIT_SEARCH_LIMIT),
      this._yahoo.searchSymbols(query, YAHOO_SEARCH_LIMIT),
      ...this._ccxt.map((adapter) => adapter.searchSymbols(query, CCXT_SEARCH_LIMIT)),
    ])
    const results = [bybit, yahoo, ...ccxt]
    if (results.every((result) => !result.ok)) {
      return err(new Error("no symbol source answered"))
    }
    const merged: SymbolHit[] = []
    if (bybit.ok) {
      merged.push(...bybit.value)
    }
    for (const result of ccxt) {
      if (result.ok) {
        merged.push(...result.value)
      }
    }
    if (yahoo.ok) {
      merged.push(...yahoo.value)
    }
    return ok(merged.slice(0, MAX_RESULTS))
  }
}
