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
