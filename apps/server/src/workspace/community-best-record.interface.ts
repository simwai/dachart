import { type ParamSetInputs } from '@dachart/shared/param-set-inputs.type.js'
import { type ParamSetRunType } from '@dachart/shared/param-set-run-type.type.js'

/** The reigning Community Best champion for one key, as the
 * service hands it out (the wire view is the same shape). */
export interface CommunityBestRecord {
  readonly scriptKey: string
  readonly exchange: string
  readonly symbolId: string
  readonly timeframe: string
  readonly inputs: ParamSetInputs
  readonly scoreKind: 'stern'
  readonly score: number
  readonly oosScore: number | null
  readonly netProfitPct: number | null
  readonly maxDrawdownPct: number | null
  readonly closedTrades: number
  readonly windowFirstBarMs: number
  readonly windowLastBarMs: number
  readonly barCount: number
  readonly runType: ParamSetRunType
  readonly contributorCount: number
  readonly challengeCount: number
  readonly runAtMs: number
}
