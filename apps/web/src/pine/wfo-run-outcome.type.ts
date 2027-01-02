import { type WfoJobCheckpoint } from '@dachart/shared/wfo-job-checkpoint.interface.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.interface.js'
import { type Result } from 'super-result'
import { type WfoRunError } from './wfo-run-error.type.js'

/** A run's outcome beside the record-or-error pair: a paused run
 * produced no record, only the checkpoint it holds at. */
export type WfoRunOutcome =
  | Result<WfoRunRecord, WfoRunError>
  | { readonly kind: 'paused'; readonly checkpoint: WfoJobCheckpoint }
