import { ok, type Result } from 'super-result'
import { ref } from 'vue'

import {
  WFO_DEFAULT_SEARCH_BUDGET,
  WFO_DEFAULT_SEARCH_SEED,
  type WfoCadence,
  type WfoConfig,
  type WfoPreset,
  type WfoScoreKind,
  type WfoSearch,
  type WfoValidation,
} from '@dachart/shared/wfo.js'
import { resolveWfoAxes } from '@dachart/shared/wfo-axes-helpers.js'
import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'
import { type WfoJobCheckpoint } from '@dachart/shared/wfo-job-checkpoint.interface.js'
import { type WfoJobProgress } from '@dachart/shared/wfo-job-progress.interface.js'
import { type WfoJobRecord } from '@dachart/shared/wfo-job-record.interface.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.interface.js'
import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.interface.js'

import { acquireWfoJob, releaseWfoJob } from './wfo-active-jobs'
import { type WfoActiveJob } from './wfo-active-job.interface'
import { applyTargetForRecord, betterScoredCandidate, liveBestUpdate } from './wfo-apply'
import { type WfoBoolDraft } from './wfo-bool-draft.interface.js'
import { type WfoCatDraft } from './wfo-cat-draft.interface.js'
import { type WfoDimDraft } from './wfo-dim-draft.interface.js'
import { type WfoDurability } from './wfo-durability.interface.js'
import { type WfoFitAdjustment } from './wfo-fit-adjustment.interface.js'
import { type WfoJobSession } from './wfo-job-session.interface.js'
import { type WfoJobSessionDraft } from './wfo-job-session-draft.interface.js'
import { type WfoJobSessionHooks } from './wfo-job-session-hooks.interface.js'
import { type WfoPauseFlag } from './wfo-pause-flag.interface.js'
import { sharedWfoPool } from './wfo-pool'
import { type WfoProgress } from './wfo-progress.interface.js'
import { type WfoRunContext } from './wfo-run-context.interface.js'
import { type WfoRunHooks } from './wfo-run-hooks.interface.js'
import { runSingleWindow, runWalkForward } from './wfo-runner'
import { deleteWfoJob, saveWfoJob, saveWfoJobProgress, saveWfoResult } from './wfo-store'
import { toPersistedTrialList } from './wfo-trial-retention'

/**
 * Per-instance optimiser sessions: the registry and the job
 * execution, lifted out of the panel component.
 *
 * The panel used to be a singleton: one component instance held
 * every strategy's draft, progress and best record, and one
 * execution handle served the whole tester — switching strategies
 * showed the previous strategy's state (including its WFO best
 * block) and no second job could start while any job ran. A
 * session per instance key owns that state instead. An execution
 * runs inside its job's session under its own scope on the one
 * shared worker pool (the pool is bounded once for the device;
 * the scope is what the execution starts and stops), so a job for
 * strategy B starts and runs while strategy A's job is still
 * going; the panel is only a view onto the session of the
 * strategy it currently shows.
 */

const _sessions = new Map<string, WfoJobSession>()
/** Bumped whenever a session joins the registry, so computeds
 * that enumerate the sessions re-run for the new entry (the refs
 * inside a session carry their own updates). */
const _registryVersion = ref(0)

/** A tester entry key ("<pane>:<instance>") is how a job routes
 * its live applies to its own chart instance from anywhere;
 * instance keys of any other shape belong to surfaces without a
 * routable entry (the standalone tester), whose jobs apply only
 * while their own panel is bound to them. */
const TESTER_ENTRY_KEY = /^\d+:/

export function testerEntryKeyFor(instanceKey: string): string | undefined {
  return TESTER_ENTRY_KEY.test(instanceKey) ? instanceKey : undefined
}

function emptyDraft(): WfoJobSessionDraft {
  return {
    cadence: 'month',
    minTrainMonths: 6,
    score: 'stern',
    gate: true,
    validation: 'walk-forward',
    search: 'bayesian',
    budget: WFO_DEFAULT_SEARCH_BUDGET,
    seed: WFO_DEFAULT_SEARCH_SEED,
    presetNotice: undefined,
    dimDrafts: [],
    catDrafts: [],
    boolDrafts: [],
    autoFit: [],
    scriptKey: undefined,
  }
}

export function createWfoJobSession(
  instanceKey: string,
  draft?: WfoJobSessionDraft,
): WfoJobSession {
  const seed = draft ?? emptyDraft()
  const session: WfoJobSession = {
    instanceKey,
    standalone: testerEntryKeyFor(instanceKey) === undefined,
    cadence: ref<WfoCadence>(seed.cadence),
    minTrainMonths: ref<number>(seed.minTrainMonths),
    score: ref<WfoScoreKind>(seed.score),
    gate: ref<boolean>(seed.gate),
    validation: ref<WfoValidation>(seed.validation),
    search: ref<WfoSearch>(seed.search),
    budget: ref<number>(seed.budget),
    seed: ref<number>(seed.seed),
    presetNotice: ref<WfoPreset | undefined>(seed.presetNotice),
    dimDrafts: ref<WfoDimDraft[]>(seed.dimDrafts),
    catDrafts: ref<WfoCatDraft[]>(seed.catDrafts),
    boolDrafts: ref<WfoBoolDraft[]>(seed.boolDrafts),
    autoFit: ref<readonly WfoFitAdjustment[]>(seed.autoFit),
    scriptKey: ref<string | undefined>(seed.scriptKey),
    draftSeeded: draft !== undefined,
    view: ref<'setup' | 'running' | 'results'>('setup'),
    // "New" is the landing tab (Simon's decision, 2027-01-01):
    // entering a strategy's panel means starting work, so the
    // new-run form is the entry state and the stored runs wait
    // one click away under "Runs".
    setupTab: ref<'runs' | 'new'>('new'),
    progress: ref<WfoProgress | undefined>(undefined),
    record: ref<WfoRunRecord | undefined>(undefined),
    recordProvenance: ref<'run' | 'stored'>('run'),
    runError: ref<string | undefined>(undefined),
    runInfo: ref<string | undefined>(undefined),
    jobBlockedNote: ref<string | undefined>(undefined),
    appliedNote: ref<string | undefined>(undefined),
    bestSoFar: ref<WfoScoredCandidate | undefined>(undefined),
    liveTrials: ref<readonly WfoPersistedTrial[]>([]),
    appliedFoldIndex: ref<number | undefined>(undefined),
    activeStoredJob: ref<WfoJobRecord | undefined>(undefined),
    liveScored: [],
    poolScope: undefined,
    cancelFlag: undefined,
    pauseFlag: undefined,
    activeClaim: undefined,
    detachMark: 0,
    liveFlushTimer: undefined,
  }
  return session
}

/** The session for an instance, created on first use. A draft
 * builder is honoured only at creation (and by an explicit
 * seedWfoJobSessionDraft later): an existing session keeps the
 * draft its own instance built. */
export function wfoJobSessionFor(
  instanceKey: string,
  buildDraft?: () => WfoJobSessionDraft,
): WfoJobSession {
  const existing = _sessions.get(instanceKey)
  if (existing !== undefined) {
    return existing
  }
  const session = createWfoJobSession(
    instanceKey,
    buildDraft === undefined ? undefined : buildDraft(),
  )
  _sessions.set(instanceKey, session)
  _registryVersion.value += 1
  return session
}

/** Fill an unseeded session's draft from its own instance's
 * props: a session created as an execution shell for a foreign
 * job carries a placeholder draft until the panel binds to that
 * job's instance. */
export function seedWfoJobSessionDraft(session: WfoJobSession, draft: WfoJobSessionDraft): void {
  if (session.draftSeeded) {
    return
  }
  session.cadence.value = draft.cadence
  session.minTrainMonths.value = draft.minTrainMonths
  session.score.value = draft.score
  session.gate.value = draft.gate
  session.validation.value = draft.validation
  session.search.value = draft.search
  session.budget.value = draft.budget
  session.seed.value = draft.seed
  session.presetNotice.value = draft.presetNotice
  session.dimDrafts.value = draft.dimDrafts
  session.catDrafts.value = draft.catDrafts
  session.boolDrafts.value = draft.boolDrafts
  session.autoFit.value = draft.autoFit
  session.scriptKey.value = draft.scriptKey
  session.draftSeeded = true
}

/** Every live session (the jobs column's executing set reads
 * this). Reading it inside a computed subscribes that computed
 * to sessions joining the registry. */
export function allWfoJobSessions(): readonly WfoJobSession[] {
  void _registryVersion.value
  return [..._sessions.values()]
}

/** Test seam: drop every session (a test's sessions must not leak
 * into the next case's registry). */
export function resetWfoJobSessions(): void {
  _sessions.clear()
  _registryVersion.value += 1
}

/**
 * The owning UI went away: detach every session. Cancelling a
 * session's pool scope is resource cleanup only — the scope's
 * queued runs fail and its in-flight ones are discarded, while
 * the shared pool's workers live on for the next mount — it is
 * NOT a job termination: the detached flag
 * disarms each in-flight execution's settle (see the guard in
 * executeWfoJob), so a durable job survives at its last
 * checkpoint and the checkpoint/resume path picks it up on the
 * next mount. Only an explicit user Cancel ends a job.
 */
export function detachAllWfoJobSessions(): void {
  for (const session of _sessions.values()) {
    session.detachMark += 1
    session.poolScope?.cancel()
    if (session.liveFlushTimer !== undefined) {
      clearTimeout(session.liveFlushTimer)
      session.liveFlushTimer = undefined
    }
    releaseWfoJobSessionClaim(session)
  }
}

/** The session claim for a job, built in one place: the
 * execution acquires it on entry, and the panel's start path
 * acquires it earlier still — before its first layout write. */
export function buildWfoJobClaim(
  job: WfoJobRecord,
  label: string,
): Result<WfoActiveJob, WfoActiveJob> {
  return acquireWfoJob({
    instanceKey: job.context.instanceKey,
    jobId: `${job.context.instanceKey}#${Date.now()}`,
    label,
    startedAtMs: Date.now(),
  })
}

/** The one release of a session's claim: every settle path and
 * the detach path read the same field and clear it, so a second
 * call is a no-op and neither path can resurrect or strand the
 * claim. */
export function releaseWfoJobSessionClaim(session: WfoJobSession): void {
  if (session.activeClaim !== undefined) {
    releaseWfoJob(session.activeClaim.jobId)
    session.activeClaim = undefined
  }
}

/** A job's own context, rebuilt from its record: a resumed job
 * runs on the snapshot it started with — its script, its inputs,
 * its stored candle window — never on whatever the chart shows
 * by the time the user comes back. */
export function wfoJobContext(job: WfoJobRecord): WfoRunContext {
  const context = job.context
  return {
    source: context.source,
    symbol: context.symbol,
    timeframe: context.timeframe,
    appTimeframe: context.appTimeframe,
    candles: job.candles,
    baseInputs: context.baseInputs,
    properties: context.properties,
    config: context.config,
    initialCapital: context.initialCapital,
    strategyTitle: context.strategyTitle,
    dataSource: context.dataSource,
    poolSize: context.poolSize,
  }
}

function flushSessionTrials(session: WfoJobSession): void {
  session.liveFlushTimer = undefined
  session.liveTrials.value = toPersistedTrialList(session.liveScored)
}

function noteSessionScored(session: WfoJobSession, entry: WfoScoredCandidate): void {
  session.liveScored.push(entry)
  if (session.liveFlushTimer === undefined) {
    session.liveFlushTimer = setTimeout(() => {
      flushSessionTrials(session)
    }, 250)
  }
}

/** State what the run applied, in the run's own terms. Applies
 * happen live while the run runs (the hooks below), never at the
 * settle, so this note only ever describes what already stands
 * in the instance's settings. Sessions without a layout instance
 * (standalone) carry no applied note. */
function noteFromRecord(
  session: WfoJobSession,
  hooks: WfoJobSessionHooks,
  record: WfoRunRecord,
  trigger: 'finished' | 'cancelled',
): void {
  if (session.standalone) {
    return
  }
  const t = hooks.translate
  const validation = resolveWfoAxes(record.config).validation
  if (validation === 'single-window') {
    session.appliedNote.value =
      trigger === 'cancelled'
        ? t('tester.wfo.appliedSearchBestCancelled')
        : t('tester.wfo.appliedSearchBest')
    return
  }
  const target = applyTargetForRecord(record)
  if (target !== undefined) {
    session.appliedNote.value =
      trigger === 'cancelled'
        ? t('tester.wfo.appliedFinalFoldCancelled', { fold: (target.foldIndex ?? 0) + 1 })
        : t('tester.wfo.appliedFinalFold', { fold: (target.foldIndex ?? 0) + 1 })
    return
  }
  // The final fold produced no winner: the last fold whose
  // winner the live stream applied stays in the settings, and
  // the note says so rather than claiming nothing was applied.
  if (session.appliedFoldIndex.value !== undefined) {
    session.appliedNote.value =
      trigger === 'cancelled'
        ? t('tester.wfo.appliedFinalFoldCancelled', { fold: session.appliedFoldIndex.value + 1 })
        : t('tester.wfo.appliedEarlierFold', { fold: session.appliedFoldIndex.value + 1 })
    return
  }
  session.appliedNote.value = t('tester.wfo.appliedNone')
}

/** State the outcome when a cancelled run produced no record
 * at all (its pool died mid-search): whatever the live stream
 * had already applied stays applied — the best-so-far of a
 * single-window search, the last completed fold's winner of a
 * walk-forward run — and the note names it, or says plainly
 * that nothing was ever scored. */
function noteCancelledWithoutRecord(
  session: WfoJobSession,
  hooks: WfoJobSessionHooks,
  config: WfoConfig,
): void {
  if (session.standalone) {
    return
  }
  const t = hooks.translate
  const validation = resolveWfoAxes(config).validation
  if (validation === 'walk-forward') {
    session.runInfo.value =
      session.appliedFoldIndex.value !== undefined
        ? t('tester.wfo.appliedFinalFoldCancelled', { fold: session.appliedFoldIndex.value + 1 })
        : t('tester.wfo.cancelledNoBest')
    return
  }
  session.runInfo.value =
    session.bestSoFar.value !== undefined
      ? t('tester.wfo.appliedSearchBestCancelled')
      : t('tester.wfo.cancelledNoBest')
}

/**
 * Execute a job inside its session: fresh, resumed or winding
 * down, every run goes through here so the durability wiring
 * exists exactly once. The job record was written before the
 * first evaluation; each checkpoint rewrites its progress
 * sidecar (writes are chained — IndexedDB puts of the same
 * record must not land out of order); completion converts the
 * job into a stored result and deletes it, so a run is a job
 * while it is in flight and a result once it is done, never both.
 *
 * The execution takes its own scope on the shared worker pool
 * and cancels that scope at the settle, and it writes only its
 * own session's state — which is what lets two strategies' jobs run
 * at the same time: neither execution touches the other's draft,
 * progress, record or scope, and the pool's worker bound holds
 * for both together.
 */
export async function executeWfoJob(
  session: WfoJobSession,
  job: WfoJobRecord,
  progress: WfoJobProgress | undefined,
  options: {
    readonly cancelPreset: boolean
    readonly fresh: boolean
    readonly claim?: WfoActiveJob | undefined
  },
  hooks: WfoJobSessionHooks,
): Promise<void> {
  // The session claim and the durable store are two halves of
  // the one-active-job rule, composed here: the claim (the
  // optimiser train's registry) guards this session — it also
  // covers a run whose durable write failed — and the store
  // enforces the same instanceKey across sessions. A job whose
  // instance is already claimed in this session never starts
  // twice. The claim guards the job's OWN instance only: a job
  // for another instance is another session's business and never
  // blocked here.
  const axes = resolveWfoAxes(job.context.config)
  const claim =
    options.claim !== undefined ? ok(options.claim) : buildWfoJobClaim(job, hooks.claimLabel(job))
  if (!claim.ok) {
    session.jobBlockedNote.value = hooks.translate('tester.wfo.jobBlockedNote', {
      job: claim.error.label,
    })
    return
  }
  session.activeClaim = claim.value
  // The detach mark this execution answers to: if the owning UI
  // goes away while it runs, detachAllWfoJobSessions bumps the
  // mark and the settle below stands down (see the guard there).
  const detachMark = session.detachMark
  const t = hooks.translate
  // Live applies route by the job's own tester entry key, so a
  // background job writes its own instance's settings and never
  // the strategy on screen. Entry-key-less (standalone) jobs
  // route only while the panel is bound to them.
  const entryKey = testerEntryKeyFor(job.context.instanceKey)
  const routable = entryKey !== undefined || hooks.isBound(job)
  try {
    session.activeStoredJob.value = job
    session.runError.value = undefined
    session.runInfo.value = undefined
    session.appliedNote.value = undefined
    session.jobBlockedNote.value = undefined
    // The best-so-far the live stream tracks: seeded from the
    // checkpoint being resumed (those candidates were applied
    // live when they were first scored), then tracked through
    // the scored hook below. The last fold whose winner was
    // applied is seeded the same way, so a resumed run's settle
    // note still names the fold the settings carry.
    session.bestSoFar.value = undefined
    session.liveScored.length = 0
    for (const entry of progress?.checkpoint.currentFoldScored ?? []) {
      session.bestSoFar.value = betterScoredCandidate(session.bestSoFar.value, entry)
      session.liveScored.push(entry)
    }
    flushSessionTrials(session)
    session.appliedFoldIndex.value = undefined
    for (const fold of progress?.checkpoint.folds ?? []) {
      if (fold.winnerInputs !== null) {
        session.appliedFoldIndex.value = fold.index
      }
    }
    session.view.value = 'running'
    session.progress.value = undefined
    // This execution's scope on the shared pool, named by its
    // claim (unique per execution): every run the runner issues
    // goes through it, and the settle — or a user cancel, or a
    // detach — stops the job by cancelling exactly this scope.
    const poolScope = sharedWfoPool().scoped(claim.value.jobId)
    session.poolScope = poolScope
    // This execution's own flags: the session fields point at
    // them while this execution is the session's latest, but the
    // execution reads its own objects — a newer execution of the
    // same session (a remount's resume) replaces the fields, and
    // its flags are not this execution's verdict.
    const cancelFlag = { cancelled: options.cancelPreset }
    const pauseFlag: WfoPauseFlag = { requested: false }
    session.cancelFlag = cancelFlag
    session.pauseFlag = pauseFlag
    let lastProgress: WfoProgress | undefined
    let writeChain: Promise<void> = Promise.resolve()
    const durability: WfoDurability = {
      resume: progress?.checkpoint,
      elapsedBaseMs: progress?.elapsedMs ?? 0,
      pauseFlag,
      onCheckpoint: (checkpoint: WfoJobCheckpoint) => {
        const entry: WfoJobProgress = {
          jobId: job.jobId,
          updatedAtMs: Date.now(),
          elapsedMs: lastProgress?.elapsedMs ?? progress?.elapsedMs ?? 0,
          foldsCompleted: lastProgress?.foldsCompleted ?? checkpoint.folds.length,
          foldsTotal: lastProgress?.foldsTotal ?? 0,
          candidatesCompleted: lastProgress?.candidatesCompleted ?? checkpoint.evaluationsDone,
          candidatesTotal: lastProgress?.candidatesTotal ?? 0,
          bestScore: lastProgress?.bestScore ?? null,
          foldTrials: lastProgress?.foldTrials ?? null,
          foldTrialsTotal: lastProgress?.foldTrialsTotal ?? null,
          checkpoint,
        }
        writeChain = writeChain.then(() => saveWfoJobProgress(entry))
      },
    }
    // The optimiser's live hooks: a single-window search previews
    // each trial on the chart (walk-forward gets none — it takes
    // too long to watch combinations, Simon 2026-12-31), and the
    // live-apply stream rides the same hooks (Simon's rule,
    // 2026-12-31): a single-window search applies every new best
    // the moment it is scored, a walk-forward run applies each
    // fold's winner the moment that fold completes — so at any
    // moment, including at the settle, the instance's settings
    // already carry the best configuration found so far.
    const runHooks: WfoRunHooks = {
      onTrialStart: (_foldIndex, candidate) => {
        if (axes.validation === 'single-window' && routable) {
          hooks.preview(entryKey, candidate.inputs)
        }
      },
      onCandidateScored: (_foldIndex, entry) => {
        noteSessionScored(session, entry)
        const update = liveBestUpdate(session.bestSoFar.value, entry)
        session.bestSoFar.value = update.best
        if (update.isNewBest && axes.validation === 'single-window' && routable) {
          hooks.apply(entryKey, {
            inputs: entry.candidate.inputs,
            validation: 'single-window',
            trigger: 'new_best',
          })
        }
      },
      onFoldWinner: (foldIndex, inputs) => {
        session.appliedFoldIndex.value = foldIndex
        if (routable) {
          hooks.apply(entryKey, {
            inputs,
            validation: 'walk-forward',
            trigger: 'new_best',
            foldIndex,
          })
        }
      },
    }
    const runner = axes.validation === 'single-window' ? runSingleWindow : runWalkForward
    const outcome = await runner(
      wfoJobContext(job),
      poolScope,
      (next: WfoProgress) => {
        lastProgress = next
        session.progress.value = next
      },
      cancelFlag,
      runHooks,
      durability,
    )
    await writeChain
    if (session.detachMark !== detachMark) {
      // The owning UI went away mid-run (the tester subtree
      // remounted under it — the guest save prompt's appearance
      // does exactly that — or the user navigated away): the
      // detach path already cancelled this execution's pool
      // scope, so the outcome above is the scope-stopped failure,
      // not a verdict on this
      // run. Nothing settles here: no result conversion, no
      // deletion, no error note. The job keeps its last
      // checkpoint and its running status in the store, and the
      // next mount resumes it from that checkpoint like any
      // interrupted run — an explicit user Cancel stays the only
      // termination path, and it needs no help from here (the
      // cancel path persisted its own cancelled mark, which the
      // next mount finalises). A pause the user asked for just
      // before the detach is honoured, so the job waits paused
      // instead of resuming unasked. The session's execution
      // state is cleared either way: this execution is over, and
      // a stale executing mark would block the next mount's
      // resume (its guard reads the same field). The clears are
      // guarded by the claim identity, so a NEWER execution of
      // the same session (a remount that already resumed the
      // job) keeps its own state untouched.
      if (session.activeClaim === undefined || session.activeClaim.jobId === claim.value.jobId) {
        session.activeStoredJob.value = undefined
        session.poolScope = undefined
      }
      if (pauseFlag.requested) {
        await saveWfoJob({ ...job, status: 'paused', updatedAtMs: Date.now() })
        if (session.activeClaim === undefined || session.activeClaim.jobId === claim.value.jobId) {
          session.setupTab.value = 'runs'
          session.view.value = 'setup'
        }
      }
      return
    }
    // The runner has settled, so no run of this execution is
    // outstanding except any the finish boundary stranded in the
    // scope's queue: cancelling the scope drops exactly those and
    // leaves the shared pool — and any other job on it — running.
    poolScope.cancel()
    session.poolScope = undefined
    session.activeStoredJob.value = undefined
    if (!('ok' in outcome)) {
      // Checkpoint-pause: the job holds at its final checkpoint.
      await saveWfoJob({ ...job, status: 'paused', updatedAtMs: Date.now() })
      await hooks.refreshLists()
      session.setupTab.value = 'runs'
      session.view.value = 'setup'
      return
    }
    if (!outcome.ok) {
      session.setupTab.value = options.fresh ? 'new' : 'runs'
      session.view.value = 'setup'
      if (options.fresh) {
        // A run that failed before it accumulated anything leaves
        // no job behind; a resumed or winding-down job keeps its
        // checkpoint — its accumulated folds are not discarded for
        // an error a later attempt may not hit.
        await deleteWfoJob(job.jobId)
      }
      await hooks.refreshLists()
      // The runner's own cancelled verdict counts beside the
      // flag: a cancel landing at the finish boundary settles
      // the run as cancelled from inside the runner, and the
      // settle here must read that outcome the same way
      // whichever step noticed first.
      const wasCancelled = cancelFlag.cancelled || outcome.error.kind === 'cancelled'
      if (!wasCancelled) {
        session.runError.value =
          outcome.error.kind === 'too-short'
            ? t('tester.wfo.tooShort', {
                span: outcome.error.spanMonths,
                min: job.context.config.minTrainMonths,
                needed: outcome.error.neededMonths,
              })
            : outcome.error.kind === 'probe-failed'
              ? t('tester.wfo.probeFailed', { message: outcome.error.message })
              : t('tester.wfo.auditNoDimensions')
      } else {
        noteCancelledWithoutRecord(session, hooks, job.context.config)
      }
      return
    }
    let record = outcome.value
    record = await hooks.attachFunding(job, record)
    session.record.value = record
    session.recordProvenance.value = 'run'
    await saveWfoResult(record)
    // The winner joins the account's run history, so the stand
    // survives this device; a cancelled or winner-less run stores
    // nothing (the hook's paramRunFromRecord decides).
    hooks.recordParamRun(record)
    await deleteWfoJob(job.jobId)
    await hooks.refreshLists()
    if (routable) {
      hooks.resultSummary(entryKey, {
        configHash: record.configHash,
        createdAtMs: record.createdAtMs,
        foldsMeasured: record.folds.filter((fold) => fold.oos !== null).length,
        foldsTotal: record.foldsTotal,
        coverage: record.coverage,
        stitchedNetProfitPct: record.stitched.netProfitPct,
        stitchedStern: record.stitched.stern,
        stitchedCalmar: record.stitched.calmar,
      })
    }
    noteFromRecord(session, hooks, record, cancelFlag.cancelled ? 'cancelled' : 'finished')
    session.view.value = 'results'
  } finally {
    releaseWfoJob(claim.value.jobId)
    if (session.activeClaim?.jobId === claim.value.jobId) {
      session.activeClaim = undefined
    }
  }
}
