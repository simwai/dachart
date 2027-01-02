import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'

export interface PersistedTrials {
  readonly trials: readonly WfoPersistedTrial[]
  readonly truncated: boolean
}
