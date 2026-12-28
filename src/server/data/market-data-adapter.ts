import type { Result } from "super-result"

import type { SymbolHit } from "../../shared/api-types.js"
import type { Candle, CandleSource } from "../../shared/candle.js"

// Consumers route by source and depend on this contract alone, so a new
// source is a new implementation, never a new branch in a consumer. An
// adapter asked for a timeframe it does not serve returns an err: an empty
// series would be indistinguishable from a market with no data.
export interface MarketDataAdapter {
  readonly source: CandleSource
  searchSymbols(query: string, limit: number): Promise<Result<readonly SymbolHit[], Error>>
  fetchCandles(
    symbolId: string,
    timeframe: string,
    limit?: number,
  ): Promise<Result<readonly Candle[], Error>>
}
