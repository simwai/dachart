import { type CandleSource } from "./candle-schemas.js"

/** One symbol-search hit; `label` is the human-readable market/company name. */
export interface SymbolHit {
  readonly symbolId: string
  readonly source: CandleSource
  readonly label: string
  // The exchange's own name as CCXT reports it, set on hits from the
  // runtime exchange registry: the client's curated display-name map
  // covers the well-known sources, so a long-tail hit would otherwise
  // show its bare exchange id.
  readonly sourceName?: string | undefined
}
