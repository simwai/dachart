import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'

export type TrialBatcher = {
  push: (trial: WfoPersistedTrial) => void
  flushDue: (nowMs: number) => readonly WfoPersistedTrial[] | null
  pending: () => number
}
