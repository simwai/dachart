import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'
import { type CandleSource } from '@dachart/shared/candle-schemas.js'

export interface ExchangeCatalogueGroup {
  readonly source: CandleSource
  readonly hits: readonly SymbolHit[]
}
