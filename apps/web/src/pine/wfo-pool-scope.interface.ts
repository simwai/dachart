import { type WfoExecutor } from './wfo-executor.interface.js'

/**
 * One execution's handle on the shared walk-forward pool: an
 * executor whose runs are tagged with the execution's scope, plus
 * the scope's own stop. Cancelling a scope fails its queued runs
 * and discards its in-flight ones (their results are dropped when
 * they land) — the workers themselves keep running, so another
 * job's runs on the same pool are never touched. This is what
 * replaced the per-job pool terminate: a cancel used to kill a
 * whole pool because every job owned one; with one shared pool,
 * the scope is the unit a job can stop.
 */
export interface WfoPoolScope extends WfoExecutor {
  cancel(): void
}
