import { type PineInputValue } from './pine-input-value.type.js'

import { type WfoDimension, type WfoExclusion } from './wfo.js'

export interface WfoSearchSpace {
  readonly dimensions: readonly WfoDimension[]
  readonly baseInputs: Readonly<Record<string, PineInputValue>>
  readonly exclusions: readonly WfoExclusion[]
}
