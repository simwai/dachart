import { type SymbolHit } from "./symbol-hit.js"

export interface SymbolSearchResponse {
  readonly results: readonly SymbolHit[]
}
