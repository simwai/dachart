import { type SymbolHit } from "@dachart/shared/symbol-hit.js"
import { type CandleSource } from "@dachart/shared/candle.js"

export interface ExchangeCatalogueGroup {
  readonly source: CandleSource
  readonly hits: readonly SymbolHit[]
}
