import { type ParamSetInputs } from './param-set-inputs.type.js'
import { type ParamSetRunType } from './param-set-run-type.type.js'

/**
 * The reigning Community Best champion for one key, as the public
 * read endpoint serves it: the best known configuration from a
 * community optimisation run — a backtest result on past data, not
 * a promise. Anonymous by design: no account is named; the only
 * people-shaped numbers are the aggregate contributor and
 * challenge counts. `score` is the champion's window STERN on its
 * own data window (windowFirstBarMs..windowLastBarMs).
 */
export interface CommunityBestView {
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
  /** When the winning run completed (epoch ms). */
  readonly runAtMs: number
}
