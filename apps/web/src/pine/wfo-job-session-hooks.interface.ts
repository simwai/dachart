import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import type { WfoResultSummary } from '@dachart/shared/wfo.js'
import { type WfoJobRecord } from '@dachart/shared/wfo-job-record.interface.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.interface.js'

import { type WfoApplyRequest } from './wfo-apply-request.interface'

/**
 * The panel services a job execution needs, supplied by the panel
 * that started (or resumed) the job. An execution outlives the
 * panel's binding to its strategy — the user can switch strategies
 * while it runs — so every routing callback carries the job's own
 * tester entry key, resolved from the job itself, never from the
 * strategy the panel happens to show at callback time.
 */
export interface WfoJobSessionHooks {
  /** i18n lookup for the notes an execution leaves behind. */
  translate: (key: string, params?: Record<string, string | number>) => string
  /** The claim label for a job this execution acquires itself. */
  claimLabel(job: WfoJobRecord): string
  /** A live apply of a scored winner, routed to the job's own
   * tester entry (undefined routes to the panel's bound entry —
   * only used for jobs without a tester entry key). */
  apply(entryKey: string | undefined, request: WfoApplyRequest): void
  /** A live preview of the running best, same routing as apply. */
  preview(entryKey: string | undefined, inputs: Readonly<Record<string, PineInputValue>>): void
  /** The settled run's summary for the tester header, same routing
   * as apply. */
  resultSummary(entryKey: string | undefined, summary: WfoResultSummary): void
  /** True while the panel is bound to this job's instance; gates
   * the entry-key-less routing fallback above. */
  isBound(job: WfoJobRecord): boolean
  /** Attach funding totals to a settled record. Built by the
   * starting panel from its own instance's props, so a record
   * keeps its own instance's funding even when it settles while
   * another strategy is shown; a job foreign to the starting panel
   * gets the identity function. */
  attachFunding(job: WfoJobRecord, record: WfoRunRecord): Promise<WfoRunRecord>
  /** Record a settled run in the parameter-set history. */
  recordParamRun(record: WfoRunRecord): void
  /** Reload the panel's stored-result and stored-job lists after a
   * settle changed them. */
  refreshLists(): Promise<void>
}
