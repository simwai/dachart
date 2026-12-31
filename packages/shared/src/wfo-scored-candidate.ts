import { type WfoCandidate } from './wfo-candidate.js'

export interface WfoScoredCandidate {
  readonly candidate: WfoCandidate
  /** The selection score; undefined is possible for Calmar (no
   * drawdown to divide by) and ranks below every defined score. */
  readonly score: number | undefined
  readonly closedTrades: number
  readonly errored: boolean
}
