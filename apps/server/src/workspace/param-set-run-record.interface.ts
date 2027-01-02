import { type ParamSetInputs } from '@dachart/shared/param-set-inputs.type.js'
import { type ParamSetRunType } from '@dachart/shared/param-set-run-type.type.js'

/** A stored run-history entry, as the service hands it out:
 * the winner of one completed run for one script. */
export interface ParamSetRunRecord {
  readonly id: number
  readonly scriptKey: string
  readonly scriptTitle: string
  readonly runType: ParamSetRunType
  readonly symbol: string
  readonly timeframe: string
  readonly scoreKind: 'stern' | 'calmar'
  readonly score: number | null
  readonly closedTrades: number | null
  readonly inputs: ParamSetInputs
  readonly runAtMs: number
}
