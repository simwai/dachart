import { type PineCandle } from './pine-candle.interface.js'
import { type WfoJobContext } from './wfo-job-context.interface.js'

/**
 * A walk-forward job: the durable record created the moment a run
 * starts, before its first evaluation. It lives in IndexedDB next
 * to the finished results and is deleted when the run completes —
 * completion writes the ordinary run record, so a job and a result
 * never describe the same run twice. A job whose status is
 * 'cancelled' is a wind-down waiting to be finalised: the next
 * panel visit re-enters the runner with the cancel flag set, which
 * stitches the accumulated folds into a cancelled run record
 * instead of discarding them. A 'paused' job holds at its last
 * checkpoint: it never auto-resumes, only an explicit resume
 * continues it. 'running' and 'paused' are both active — the store
 * admits at most one active job per script instance.
 */
export interface WfoJobRecord {
  readonly jobId: string
  readonly configHash: string
  readonly status: 'running' | 'paused' | 'cancelled'
  readonly createdAtMs: number
  readonly updatedAtMs: number
  readonly context: WfoJobContext
  /** The run's data window, stored once at start: a resumed job
   * measures exactly the bars the original run measured, whatever
   * the chart shows by the time the user returns. */
  readonly candles: readonly PineCandle[]
}
