import { type WfoFoldRecord } from './wfo-fold-record.interface.js'
import { type WfoMetricsSummary } from './wfo-metrics-summary.interface.js'
import { type WfoScoredCandidate } from './wfo-scored-candidate.interface.js'
import { type WfoStitchSegment } from './wfo-stitch-segment.type.js'

/**
 * The resumable state of a walk-forward job, checkpointed after
 * every finished evaluation so a page reload loses at most the one
 * evaluation in flight. Everything the runner needs to continue
 * exactly where it stopped is here: the probe/static results (so
 * they are never re-measured), the finished fold records with their
 * stitch segments, and the current fold's scored candidates in
 * evaluation order — a sampled search replays those observations
 * into a fresh searcher built from the same seed and proposes the
 * identical next candidate, so a resumed run's record equals an
 * uninterrupted run's record.
 *
 * Null is "not done yet" (a record is JSON-shaped; undefined does
 * not survive storage). `currentFoldIndex` is -1 between folds.
 * `currentFoldStage` is 'evaluated' once the fold's search has
 * finished and only its out-of-sample run remains.
 */
export interface WfoJobCheckpoint {
  readonly probeMs: number | null
  readonly staticResult: WfoMetricsSummary | null
  readonly staticTrades: number
  readonly evaluationsDone: number
  readonly folds: readonly WfoFoldRecord[]
  readonly segments: readonly WfoStitchSegment[]
  readonly currentFoldIndex: number
  readonly currentFoldStage: 'evaluating' | 'evaluated'
  readonly currentFoldScored: readonly WfoScoredCandidate[]
  readonly currentFoldExhaustive: boolean
  readonly runExhaustive: boolean
}
