import { type WfoJobProgress } from '@dachart/shared/wfo-job-progress.interface.js'
import { type WfoJobRecord } from '@dachart/shared/wfo-job-record.interface.js'

/** A stored job with its progress sidecar, as the Läufe list
 * reads them: the job is the durable record, the progress is its
 * last checkpoint's readout (absent only in the moment between
 * the job's creation and its first checkpoint). */
export interface WfoJobEntry {
  readonly job: WfoJobRecord
  readonly progress: WfoJobProgress | undefined
}
