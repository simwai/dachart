import { type WfoSearch } from './wfo.js'

import { type WfoSearchSpace } from './wfo-search-space.interface.js'

export interface WfoSearchOptions {
  readonly kind: WfoSearch
  readonly space: WfoSearchSpace
  /** Evaluations the search may spend. Grid ignores it — a grid
   * is exhaustive by definition, bounded by the space audit. */
  readonly budget: number
  readonly seed: number
}
