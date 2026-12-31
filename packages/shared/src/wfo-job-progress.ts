import { type WfoJobCheckpoint } from './wfo-job-checkpoint.js'

/**
 * A job's progress sidecar, rewritten after every checkpoint while
 * the job record itself is written once. Keeping the two apart
 * means a per-evaluation checkpoint never re-serialises the job's
 * candle window. The display fields are the Läufe row's readout
 * (fold, evaluations, best score so far, elapsed), snapshotted at
 * checkpoint time; `elapsedMs` is the accumulated elapsed the
 * resumed runner continues counting from.
 */
export interface WfoJobProgress {
  readonly jobId: string
  readonly updatedAtMs: number
  readonly elapsedMs: number
  readonly foldsCompleted: number
  readonly foldsTotal: number
  readonly candidatesCompleted: number
  readonly candidatesTotal: number
  readonly bestScore: number | null
  readonly checkpoint: WfoJobCheckpoint
}
