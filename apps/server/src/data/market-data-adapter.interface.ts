import type { Result } from 'super-result'

import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'
import type { Candle } from '@dachart/shared/candle.interface.js'
import type { CandleSource } from '@dachart/shared/candle-schemas.js'

// Consumers route by source and depend on this contract alone, so a new
// source is a new implementation, never a new branch in a consumer. An
// adapter asked for a timeframe it does not serve returns an err: an empty
// series would be indistinguishable from a market with no data.
//
// The trailing userId is the bring-your-own-token seam: the market-data
// routes are public, so the id is the caller's account id or undefined
// for a guest. Shared-feed adapters ignore it; a credential-gated
// adapter (OANDA) resolves the user's own credential from it and stays
// silent for anyone without one.
export interface MarketDataAdapter {
  readonly source: CandleSource
  searchSymbols(
    query: string,
    limit: number,
    userId?: number,
  ): Promise<Result<readonly SymbolHit[], Error>>
  fetchCandles(
    symbolId: string,
    timeframe: string,
    limit?: number,
    userId?: number,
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
    userId?: number,
  ): Promise<Result<readonly Candle[], Error>>
}
