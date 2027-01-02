import { type CommunityOutcome } from './community-outcome.type.js'
import { type ParamSetInputs } from './param-set-inputs.type.js'
import { type ParamSetRunType } from './param-set-run-type.type.js'

/**
 * One entry of an account's run history for a script: the winner
 * parameter set of a completed run, stored automatically when the
 * run finished. The origin fields (symbol, timeframe, score, date)
 * are a label, not a restriction — the set may be applied to any
 * chart of the same script.
 */
export interface ParamSetRunView {
  readonly id: string
  readonly scriptKey: string
  readonly scriptTitle: string
  readonly runType: ParamSetRunType
  readonly symbol: string
  readonly timeframe: string
  readonly scoreKind: 'stern' | 'calmar'
  readonly score: number | null
  readonly closedTrades: number | null
  readonly inputs: ParamSetInputs
  /** When the run completed (epoch ms, the run record's own time). */
  readonly runAtMs: number
  /** Present on the upload response only: what the run's Community
   * Best challenge did. Absent on history listings. */
  readonly communityOutcome?: CommunityOutcome | undefined
}
