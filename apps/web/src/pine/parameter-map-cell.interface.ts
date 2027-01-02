import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'

/** One cell of the parameter map: the best trial inside the bin
 * pair, never an average, plus how many trials landed there. */
export interface ParameterMapCell {
  readonly xIndex: number
  readonly yIndex: number
  readonly best: WfoPersistedTrial | null
  readonly count: number
}
