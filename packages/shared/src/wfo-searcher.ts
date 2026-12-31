import { type WfoCandidate } from './wfo-candidate.js'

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
  next(): WfoCandidate | undefined
  observe(candidate: WfoCandidate, score: number | undefined, closedTrades: number): void
}
