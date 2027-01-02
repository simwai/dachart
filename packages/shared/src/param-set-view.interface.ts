import { type ParamSetInputs } from './param-set-inputs.type.js'

/**
 * A named parameter set: a candidate the user deliberately kept
 * from a run's top sets under their own name. It carries the same
 * origin label as a history entry (where the candidate was found),
 * plus the name the user gave it. Named sets are renameable and
 * deletable; history entries are neither — they are the record of
 * what ran.
 */
export interface ParamSetView {
  readonly id: string
  readonly scriptKey: string
  readonly scriptTitle: string
  readonly name: string
  readonly symbol: string
  readonly timeframe: string
  readonly scoreKind: 'stern' | 'calmar'
  readonly score: number | null
  readonly closedTrades: number | null
  readonly inputs: ParamSetInputs
  /** When the run that produced the candidate completed (epoch ms). */
  readonly runAtMs: number
}
