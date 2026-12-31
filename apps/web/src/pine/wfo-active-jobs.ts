import { err, ok, type Result } from 'super-result'
import { computed, reactive, type ComputedRef } from 'vue'

/**
 * The active optimisation jobs of this session, keyed by script
 * instance (the tester entry key: pane + instance). Simon's rule
 * (2026-12-31): an instance never has two optimisation jobs at
 * once, in either search mode — a job's outcome is applied
 * directly to the instance's settings, so two live jobs on one
 * instance would race on the same settings and leave the user
 * unable to tell which result they are looking at.
 *
 * The map is reactive so surfaces that read it (the settings
 * sheet's suspension state, the panel's start guard) update the
 * moment a job starts or ends. The durability train's IndexedDB
 * job store is the cross-session registry and enforces the same
 * rule from its `instanceKey`; this session registry is the
 * in-page half of that seam and the two share the key shape.
 */
export interface WfoActiveJob {
  readonly instanceKey: string
  readonly jobId: string
  /** Human-readable name of the running job, for the blocked note. */
  readonly label: string
  readonly startedAtMs: number
}

const _jobs = reactive(new Map<string, WfoActiveJob>())

export function activeWfoJobFor(instanceKey: string): WfoActiveJob | undefined {
  return _jobs.get(instanceKey)
}

/** How many optimisation jobs this session is executing right
 * now, across all instances. Surfaces that must not interrupt a
 * working run (the guest save prompt) read this: a job's own
 * live-apply writes are saves too, and a prompt raised by one
 * must wait for the job to settle. */
export const activeWfoJobCount: ComputedRef<number> = computed(() => _jobs.size)

/**
 * Claim the instance for a new job. Ok with the claimed job when
 * the instance was free; err with the job already running on it
 * when it was not — the caller names that job in its blocked note
 * instead of starting a second one.
 */
export function acquireWfoJob(job: WfoActiveJob): Result<WfoActiveJob, WfoActiveJob> {
  const existing = _jobs.get(job.instanceKey)
  if (existing !== undefined) {
    return err(existing)
  }
  _jobs.set(job.instanceKey, job)
  return ok(job)
}

export function releaseWfoJob(jobId: string): void {
  let released = false
  for (const [key, job] of _jobs) {
    if (job.jobId === jobId) {
      _jobs.delete(key)
      released = true
    }
  }
  if (released && _jobs.size === 0) {
    for (const listener of [..._settledListeners]) {
      listener()
    }
  }
}

const _settledListeners = new Set<() => void>()

/** Be told the moment the last active job of the session
 * settles (the registry empties). An explicit notification, not
 * a reactive watch: the consumer (the guest save prompt's held
 * raise) must fire at exactly this moment, and a subscription
 * says so in the code instead of relying on effect scheduling.
 * Returns the unsubscribe. */
export function onWfoJobsSettled(listener: () => void): () => void {
  _settledListeners.add(listener)
  return () => {
    _settledListeners.delete(listener)
  }
}
