import { type WfoCandidate } from './wfo-candidate.interface.js'
import { type WfoMetricsSummary } from './wfo-metrics-summary.interface.js'

export interface WfoScoredCandidate {
  readonly candidate: WfoCandidate
  /** The selection score; undefined is possible for Calmar (no
   * drawdown to divide by) and ranks below every defined score. */
  readonly score: number | undefined
  readonly closedTrades: number
  readonly errored: boolean
  // The trial's full metrics ride along because the runner already
  // computes them to derive the score; dropping them here would
  // force a re-run for every figure the optimiser views show.
  // Optional so candidates built before this field existed (old
  // checkpoints, test fixtures) stay valid; null marks an errored
  // trial, which has no metrics.
  readonly metrics?: WfoMetricsSummary | null
}
