import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.interface.js'

import { type WfoProgress } from './wfo-progress.interface.js'

/**
 * The ONE live state a running job renders with (Simon,
 * 2027-01-02): the panel hands the jobs column the executing
 * job's session state — progress, best-so-far and the input
 * titles — and the column renders the full live detail inline in
 * that job's own list entry. There is no second rendering fed by
 * a second source; the durable sidecar rows beside it are for
 * jobs that are not executing here.
 */
export interface WfoLiveDetail {
  readonly jobId: string
  readonly progress: WfoProgress
  readonly best: WfoScoredCandidate | undefined
  readonly scoreKind: 'stern' | 'calmar'
  /** Input id → the input's real title, for the best card's
   * winning-parameter labels. */
  readonly inputTitles: Readonly<Record<string, string>>
  /** The record-so-far's first fold score curve, when one exists. */
  readonly curve: ReadonlyArray<number | null>
}
