import { type WfoJobCheckpoint } from '@dachart/shared/wfo-job-checkpoint.interface.js'

import { type WfoPauseFlag } from './wfo-pause-flag.interface.js'

/**
 * The runner's durability seam: how a run reports its resumable
 * state out and takes a checkpoint back in. The panel wires
 * `onCheckpoint` to the job store; tests wire it to memory. A run
 * without hooks behaves exactly as runs always have — durability
 * is additive, never a second procedure.
 */
export interface WfoDurability {
  /** Checkpoint of a previous attempt at this same run (same
   * config, same data window): the runner skips every evaluation
   * it records and continues with the next one. */
  readonly resume?: WfoJobCheckpoint | undefined
  /** Elapsed milliseconds accumulated by previous attempts; the
   * progress clock continues from here instead of restarting. */
  readonly elapsedBaseMs?: number | undefined
  /** Called after the probe/static phase, after every scored
   * candidate, and after every finished fold, with the complete
   * resumable state at that point. */
  readonly onCheckpoint?: ((checkpoint: WfoJobCheckpoint) => void) | undefined
  /** Checkpoint-pause: when the flag is set, the runner finishes
   * the evaluation in flight, checkpoints it, and returns a
   * paused outcome carrying the final checkpoint. */
  readonly pauseFlag?: WfoPauseFlag | undefined
}
