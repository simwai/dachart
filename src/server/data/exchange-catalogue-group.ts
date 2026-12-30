import { type SymbolHit } from "../../shared/api-types.js"
import { type CandleSource } from "../../shared/candle.js"

export interface ExchangeCatalogueGroup {
  readonly source: CandleSource
  readonly hits: readonly SymbolHit[]
}
