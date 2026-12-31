import type { Result } from "super-result"

import { type SymbolHit } from "@dachart/shared/symbol-hit.js"
import type { Candle } from "@dachart/shared/candle.js"
import type { CandleSource } from "@dachart/shared/candle-schemas.js"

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
  // The page of bars whose bar end is at or before endMs, walking back
  // from that point: chart backfill asks for history older than the
  // latest page, which fetchCandles cannot address. Optional because
  // only the candle-serving adapters can walk a range; a source
  // without it simply cannot backfill.
  fetchCandlesBefore?(
    symbolId: string,
    timeframe: string,
    endMs: number,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>>
}
