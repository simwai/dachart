import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'

export type ParameterMapCell = {
  readonly xIndex: number
  readonly yIndex: number
  readonly best: WfoPersistedTrial | null
  readonly count: number
}
