import { type MonteCarloBandPoint } from './monte-carlo-band-point.interface.js'

import { type MonteCarloMethod } from './monte-carlo-method.type.js'

/**
 * The outcome of one Monte Carlo run. Final-equity figures are
 * percentiles across the simulated paths; the recorded final is
 * the equity the trades' own order actually reached, so the
 * spread always reads against what really happened. The ruin
 * probability is the share of paths whose equity touched the
 * input's ruin line at any step.
 */
export interface MonteCarloResult {
  readonly method: MonteCarloMethod
  readonly paths: number
  readonly trades: number
  readonly seed: number
  readonly ruinDrawdownPct: number
  readonly finalP5: number
  readonly finalMedian: number
  readonly finalP95: number
  readonly finalRecorded: number
  readonly maxDrawdownMedianPct: number
  readonly maxDrawdownP90Pct: number
  readonly ruinProbabilityPct: number
  readonly bands: readonly MonteCarloBandPoint[]
  /** The recorded order's own equity at the bands' steps. */
  readonly recordedPath: readonly number[]
}
