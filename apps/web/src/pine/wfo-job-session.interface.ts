import type { Ref } from 'vue'

import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'
import type {
  WfoCadence,
  WfoPreset,
  WfoScoreKind,
  WfoSearch,
  WfoValidation,
} from '@dachart/shared/wfo.js'
import { type WfoJobRecord } from '@dachart/shared/wfo-job-record.interface.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.interface.js'
import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.interface.js'

import { type WfoActiveJob } from './wfo-active-job.interface'
import { type WfoBoolDraft } from './wfo-bool-draft.interface.js'
import { type WfoCatDraft } from './wfo-cat-draft.interface.js'
import { type WfoDimDraft } from './wfo-dim-draft.interface.js'
import { type WfoFitAdjustment } from './wfo-fit-adjustment.interface.js'
import { type WfoPauseFlag } from './wfo-pause-flag.interface.js'
import { type WfoPoolScope } from './wfo-pool-scope.interface.js'
import { type WfoProgress } from './wfo-progress.interface.js'

/**
 * One optimiser session per strategy instance: the space draft,
 * the run state and the execution handles of ONE instance's jobs.
 *
 * The panel used to hold all of this in a single component
 * instance, so switching strategies in the tester showed the
 * previous strategy's draft, progress and best record, and the one
 * panel-wide execution handle blocked starting a job for another
 * strategy while any job ran. Sessions keyed by the instance key
 * give every strategy its own state; a job executes inside its own
 * session (under its own scope on the shared worker pool) no matter which
 * strategy the panel currently shows.
 */
export interface WfoJobSession {
  /** The layout instance key the session belongs to (the store's
   * conflict key: one ACTIVE job per instance). */
  readonly instanceKey: string
  /** True when the session serves a tester entry without a layout
   * instance (the standalone surface): its jobs still run, but
   * result notes tied to a layout instance are suppressed. */
  readonly standalone: boolean
  // Space draft (edited in the setup view, read when a job starts)
  readonly cadence: Ref<WfoCadence>
  readonly minTrainMonths: Ref<number>
  readonly score: Ref<WfoScoreKind>
  readonly gate: Ref<boolean>
  readonly validation: Ref<WfoValidation>
  readonly search: Ref<WfoSearch>
  readonly budget: Ref<number>
  readonly seed: Ref<number>
  readonly presetNotice: Ref<WfoPreset | undefined>
  readonly dimDrafts: Ref<WfoDimDraft[]>
  readonly catDrafts: Ref<WfoCatDraft[]>
  readonly boolDrafts: Ref<WfoBoolDraft[]>
  readonly autoFit: Ref<readonly WfoFitAdjustment[]>
  /** The script identity (sha256 of the source) the draft was
   * built for; the stored-result lookup keys on it. Resolved
   * asynchronously on mount, so it starts undefined. */
  readonly scriptKey: Ref<string | undefined>
  /** True once a draft was seeded from this instance's own props;
   * a session created as an execution shell for a foreign job
   * stays unseeded until the panel binds to its instance. */
  draftSeeded: boolean
  // Run state (what the running/results views render)
  readonly view: Ref<'setup' | 'running' | 'results'>
  readonly setupTab: Ref<'runs' | 'new'>
  readonly progress: Ref<WfoProgress | undefined>
  readonly record: Ref<WfoRunRecord | undefined>
  /** How the shown record got here: 'run' records were applied
   * live while their job ran (no manual apply step exists for
   * them); 'stored' records were opened from storage and are not
   * applied until the user applies them. */
  readonly recordProvenance: Ref<'run' | 'stored'>
  readonly runError: Ref<string | undefined>
  readonly runInfo: Ref<string | undefined>
  readonly jobBlockedNote: Ref<string | undefined>
  readonly appliedNote: Ref<string | undefined>
  readonly bestSoFar: Ref<WfoScoredCandidate | undefined>
  readonly liveTrials: Ref<readonly WfoPersistedTrial[]>
  readonly appliedFoldIndex: Ref<number | undefined>
  /** The durable job this session is executing (or last executed),
   * for the pause/cancel marks and the stored-job views. */
  readonly activeStoredJob: Ref<WfoJobRecord | undefined>
  /** Candidates scored by the running execution, kept off the
   * reactive surface: folded into liveTrials by a throttled flush. */
  liveScored: WfoScoredCandidate[]
  // Execution handles (one execution per session at a time)
  /** The running execution's scope on the shared worker pool:
   * cancelling it stops exactly this execution's runs and leaves
   * the pool — and every other job on it — running. */
  poolScope: WfoPoolScope | undefined
  cancelFlag: { cancelled: boolean } | undefined
  pauseFlag: WfoPauseFlag | undefined
  activeClaim: WfoActiveJob | undefined
  /** Bumped when the owning UI goes away. An execution captures
   * the mark at entry; a changed mark at the settle means THIS
   * execution was detached — it keeps its durable job
   * (checkpointing continues) but writes no result and deletes
   * no job. A counter, not a flag: a remount's new execution
   * must not re-arm the detached execution's settle. */
  detachMark: number
  liveFlushTimer: ReturnType<typeof setTimeout> | undefined
}
