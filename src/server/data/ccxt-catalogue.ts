import { type SymbolHit } from "../../shared/symbol-hit.js"

export interface CcxtCatalogue {
  // The exchange's own display name as CCXT reports it ("KuCoin"),
  // carried onto the hits so the client can name a long-tail source.
  readonly exchangeName: string
  readonly hits: readonly SymbolHit[]
}
