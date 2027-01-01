import { type WfoJobCheckpoint } from './wfo-job-checkpoint.interface.js'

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
  /** The running fold's trial position at checkpoint time: trials
   * scored in the fold and the fold search's planned total (null
   * when the checkpoint carried no trial readout). Optional
   * because sidecars written before the trial readout existed
   * carry neither field and must still validate. */
  readonly foldTrials?: number | null
  readonly foldTrialsTotal?: number | null
  readonly checkpoint: WfoJobCheckpoint
}
