import { type SymbolHit } from "../../shared/symbol-hit.js"
import { type CandleSource } from "../../shared/candle.js"

export interface ExchangeCatalogueGroup {
  readonly source: CandleSource
  readonly hits: readonly SymbolHit[]
}
