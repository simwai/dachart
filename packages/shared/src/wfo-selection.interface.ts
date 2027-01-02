import { type WfoScoredCandidate } from './wfo-scored-candidate.interface.js'
import { type WfoSelectionOutcome } from './wfo-selection-outcome.type.js'

export interface WfoSelection {
  readonly outcome: WfoSelectionOutcome
  /** The best candidate by the total order, when any run succeeded. */
  readonly best: WfoScoredCandidate | undefined
}
