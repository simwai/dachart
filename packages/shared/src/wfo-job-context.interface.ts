import { type PineInputValue } from './pine-input-value.type.js'
import { type WfoConfig } from './wfo.js'

/**
 * Everything a walk-forward job needs to rebuild its run context
 * after a reload, stored with the job at start. The candles ride in
 * the job record itself (not here) because they are the one part
 * written once and never touched by a checkpoint. A resumed job
 * runs on this snapshot, never on whatever strategy or symbol the
 * chart happens to show when the user comes back — the job is the
 * record of what was started, not a view onto current state.
 */
export interface WfoJobContext {
  /** The script instance this job optimises (the layout's study
   * instance key): the store admits at most one active job per
   * instance, because a finished job's result is applied to that
   * instance's settings and two active jobs would race on it. */
  readonly instanceKey: string
  readonly source: string
  readonly symbol: string
  /** Pine timeframe spelling ("60", "D", ...). */
  readonly timeframe: string
  /** App timeframe spelling ("1h", "1d", ...), for annualisation. */
  readonly appTimeframe: string
  readonly baseInputs: Readonly<Record<string, PineInputValue>>
  readonly properties: Readonly<Record<string, PineInputValue>>
  readonly config: WfoConfig
  readonly initialCapital: number
  readonly strategyTitle: string
  readonly dataSource: string
  readonly poolSize: number
  readonly dataStartMs: number
  readonly dataEndMs: number
  readonly barCount: number
}
