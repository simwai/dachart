import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'

import { type ParameterMapBin } from './parameter-map-bin.interface.js'
import { type ParameterMapCell } from './parameter-map-cell.interface.js'

/** The whole parameter map: both axes' bins, every cell, and the
 * score range the colours scale over. */
export interface ParameterMapModel {
  readonly xBins: readonly ParameterMapBin[]
  readonly yBins: readonly ParameterMapBin[]
  readonly cells: readonly ParameterMapCell[]
  readonly minScore: number | null
  readonly maxScore: number | null
  readonly best: WfoPersistedTrial | null
}
