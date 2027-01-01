import { type WfoCandidate } from './wfo-candidate.interface.js'

/**
 * One search over one space, behind a single interface so the
 * walk-forward folds and the single window share the machinery:
 * the runner asks for the next candidate, runs it, and reports the
 * score back. A searcher never proposes the same candidate twice
 * and never exceeds its budget; `next` returning undefined is the
 * search saying it is done.
 */
export interface WfoSearcher {
  /** True when the space fit inside the budget and the search is
   * enumerating it whole: the run's honest label is grid. */
  readonly exhaustive: boolean
  readonly evaluatedCount: number
  /** Trials this search runs if it goes the distance: the
   * enumerated space's size for a grid, the configured budget
   * for a sampler. A sampler can still end early when its space
   * runs out first — the count is the plan the progress readout
   * measures against, not a promise. */
  readonly plannedTrials: number
  next(): WfoCandidate | undefined
  observe(candidate: WfoCandidate, score: number | undefined, closedTrades: number): void
}
