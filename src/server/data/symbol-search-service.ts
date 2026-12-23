// Symbol search across both universes the adapters serve: Bybit USDT
// perpetuals (local market list, cached) and Yahoo-listed equities/ETFs.
// One source failing degrades the result to the other source's hits; only
// both failing is an error, so a Yahoo outage never hides crypto symbols.

import { err, ok, type Result } from "super-result";

import type { SymbolHit } from "../../shared/api-types.js";
import type { BybitAdapter } from "./bybit-adapter.js";
import type { YahooAdapter } from "./yahoo-adapter.js";

const MAX_RESULTS = 20;

export class SymbolSearchService {
  private readonly _bybit: BybitAdapter;
  private readonly _yahoo: YahooAdapter;

  constructor(bybit: BybitAdapter, yahoo: YahooAdapter) {
    this._bybit = bybit;
    this._yahoo = yahoo;
  }

  async search(query: string): Promise<Result<readonly SymbolHit[], Error>> {
    const [crypto, stocks] = await Promise.all([
      this._bybit.searchPerpetuals(query, MAX_RESULTS),
      this._yahoo.searchSymbols(query),
    ]);
    if (!crypto.ok && !stocks.ok) {
      return err(new Error("both symbol sources failed"));
    }
    const merged: SymbolHit[] = [];
    if (crypto.ok) {
      merged.push(...crypto.value);
    }
    if (stocks.ok) {
      merged.push(...stocks.value);
    }
    return ok(merged.slice(0, MAX_RESULTS));
  }
}
