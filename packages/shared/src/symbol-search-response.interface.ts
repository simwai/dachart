import { type SymbolHit } from './symbol-hit.interface.js'

export interface SymbolSearchResponse {
  readonly results: readonly SymbolHit[]
}
