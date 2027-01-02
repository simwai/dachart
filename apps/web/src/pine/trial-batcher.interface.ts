import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'

/** The cadence buffer in front of the parameter map model: scored
 * candidates are pushed one by one and flushed on a fixed cadence,
 * never per candidate. */
export interface TrialBatcher {
  push: (trial: WfoPersistedTrial) => void
  flushDue: (nowMs: number) => readonly WfoPersistedTrial[] | null
  pending: () => number
}
