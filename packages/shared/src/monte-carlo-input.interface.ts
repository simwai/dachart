import { type MonteCarloMethod } from './monte-carlo-method.type.js'

/**
 * One Monte Carlo run over a finished tester result. The returns
 * are the closed trades' realised fractions of the equity each
 * trade closed against, in the order the trades actually closed:
 * the simulation reshuffles exactly those fractions, so a trade
 * keeps the size it had relative to the account when it happened
 * instead of being re-sized to today's equity.
 */
export interface MonteCarloInput {
  readonly returns: readonly number[]
  readonly startEquity: number
  readonly paths: number
  readonly method: MonteCarloMethod
  readonly seed: number
  /**
   * The ruin line, as a percent below the starting equity: a path
   * is ruined when its equity touches or crosses
   * startEquity × (1 − ruinDrawdownPct / 100) at any step. The
   * line is static on the starting equity, the way prop loss
   * limits are written, never trailing the path's own peak.
   */
  readonly ruinDrawdownPct: number
}
