import { type ParamSetInputs } from '@dachart/shared/param-set-inputs.type.js'

/** A stored named parameter set, as the service hands it out:
 * a top-sets candidate the user kept under their own name. */
export interface ParamSetRecord {
  readonly id: number
  readonly scriptKey: string
  readonly scriptTitle: string
  readonly name: string
  readonly symbol: string
  readonly timeframe: string
  readonly scoreKind: 'stern' | 'calmar'
  readonly score: number | null
  readonly closedTrades: number | null
  readonly inputs: ParamSetInputs
  readonly runAtMs: number
}
