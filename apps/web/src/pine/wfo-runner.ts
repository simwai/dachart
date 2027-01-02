import { err, ok } from 'super-result'

import type { FundingRatePoint } from '@dachart/shared/api-types.js'

import { computeFundingReport } from '@dachart/shared/funding.js'

import { type FundingRange } from '@dachart/shared/funding-range.interface.js'

import { PINE_PROTOCOL_VERSION } from '@dachart/shared/pine.js'
import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'

import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'

import { type PineRunRequest } from '@dachart/shared/pine-run-request.interface.js'

import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'

import { computeStrategyMetrics } from '@dachart/shared/strategy-metrics-helpers.js'

import { filterResultToWindow } from '@dachart/shared/tester-range.js'

import { type TesterRangeWindow } from '@dachart/shared/tester-range-window.interface.js'

import {
  auditSpace,
  buildFolds,
  candidateExcluded,
  enumerateCandidates,
  selectWinner,
  sha256Hex,
  stitchFolds,
  toMetricsSummary,
  wfoConfigHash,
} from '@dachart/shared/wfo.js'
import { type WfoStitchSegment } from '@dachart/shared/wfo-stitch-segment.type.js'

import { type WfoCandidate } from '@dachart/shared/wfo-candidate.interface.js'

import { type WfoFold } from '@dachart/shared/wfo-fold.interface.js'

import { type WfoFoldRecord } from '@dachart/shared/wfo-fold-record.interface.js'

import { resolveWfoAxes } from '@dachart/shared/wfo-axes-helpers.js'
import { type WfoAxes } from '@dachart/shared/wfo-axes.interface.js'

import { auditSearchSpace } from '@dachart/shared/wfo-search-audit.js'

import { createWfoSearcher } from '@dachart/shared/wfo-search.js'

import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.interface.js'

import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.interface.js'

import { type WfoJobCheckpoint } from '@dachart/shared/wfo-job-checkpoint.interface.js'

import { type WfoMetricsSummary } from '@dachart/shared/wfo-metrics-summary.interface.js'
import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'

import { type WfoRunContext } from './wfo-run-context.interface.js'

import { type WfoDurability } from './wfo-durability.interface.js'

import { type WfoRunHooks } from './wfo-run-hooks.interface.js'

import { type WfoExecutor } from './wfo-executor.interface.js'

import { type WfoProgress } from './wfo-progress.interface.js'

import { type WfoCancelFlag } from './wfo-cancel-flag.interface.js'
import { toPersistedTrials } from './wfo-trial-retention.js'
import { type WfoRunOutcome } from './wfo-run-outcome.type.js'

function runRequest(
  ctx: WfoRunContext,
  candles: readonly PineCandle[],
  inputs: Readonly<Record<string, PineInputValue>>,
): PineRunRequest {
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    source: ctx.source,
    symbol: ctx.symbol,
    timeframe: ctx.timeframe,
    candles,
    inputs,
    properties: ctx.properties,
    lean: true,
    // The worker scores the run before it crosses back, so the
    // per-trial metrics never recomputed on the UI thread.
    metricsTimeframe: ctx.appTimeframe,
  }
}

function hasError(result: PineRunResult): boolean {
  return result.errors.some((error) => error.severity === 'error')
}

/** The run's metrics: the ones the worker attached when it ran
 * the request (the normal pool path), or computed here for an
 * executor that returns bare results (the in-process test
 * executor). A windowed result never carries attachments — the
 * windowing drops them — so the OOS path keeps computing its own. */
function metricsOf(
  result: PineRunResult,
  ctx: WfoRunContext,
  candles: readonly PineCandle[],
): ReturnType<typeof computeStrategyMetrics> {
  return result.metrics ?? computeStrategyMetrics(result, { timeframe: ctx.appTimeframe, candles })
}

function scoreOf(
  result: PineRunResult,
  ctx: WfoRunContext,
  candles: readonly PineCandle[],
): {
  score: number | undefined
  closedTrades: number
  metrics: WfoMetricsSummary
} {
  const metrics = metricsOf(result, ctx, candles)
  return {
    score: ctx.config.score === 'stern' ? metrics.sternScore : metrics.calmarRatio,
    closedTrades: metrics.totalTrades,
    metrics: toMetricsSummary(metrics),
  }
}

function emptyResult(
  trades: PineRunResult['trades'],
  equity: PineRunResult['equity'],
): PineRunResult {
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    meta: undefined,
    inputs: [],
    properties: [],
    series: [],
    fills: [],
    drawings: [],
    drawingsTotal: 0,
    drawingsCapped: false,
    tables: [],
    trades,
    openPosition: undefined,
    summary: undefined,
    equity,
    errors: [],
    warnings: [],
    logs: [],
    logsTotal: 0,
    logsCapped: false,
    barsProcessed: 0,
    elapsedMs: 0,
  }
}

function compareTuples(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff !== 0) {
      return diff
    }
  }
  return 0
}

/** One seed per fold, derived from the run's stored seed: the
 * whole run replays from the single number in its config, while
 * folds still draw independent proposal streams. */
function foldSeed(seed: number, foldIndex: number): number {
  return (seed ^ Math.imul(foldIndex + 1, 0x9e3779b9)) >>> 0
}

interface FoldEvaluation {
  readonly scored: readonly WfoScoredCandidate[]
  /** Best finite score after each evaluation, in evaluation
   * order (enumeration order for a grid). */
  readonly curve: ReadonlyArray<number | null>
  readonly exhaustive: boolean
  readonly aborted: boolean
  /** A pause request landed: the scored set is complete and
   * checkpointed as far as it goes, and the search can continue
   * from it exactly (grid: the unscored rest; sampled: replay). */
  readonly paused: boolean
}

// The fold record's trial fields, spread at record build: the
// truncated flag is only present when truncation actually happened,
// so an untruncated record reads exactly like a pre-retention one.
function trialFields(scored: readonly WfoScoredCandidate[]): {
  trials: readonly WfoPersistedTrial[]
  trialsTruncated?: boolean
} {
  const persisted = toPersistedTrials(scored)
  return persisted.truncated
    ? { trials: persisted.trials, trialsTruncated: true }
    : { trials: persisted.trials }
}

function candidateKey(candidate: WfoCandidate): string {
  return candidate.tuple.join(',')
}

/** The best-so-far curve of a scored set, rebuilt the way the
 * evaluation built it live: enumeration order for a grid (its
 * completion order is timing noise), proposal order for a sampled
 * search (its curve is the proposal sequence's property). A
 * resumed fold rebuilds its curve from the checkpoint with this,
 * so the rebuilt curve is the live one by construction. */
function curveFromScored(
  scored: readonly WfoScoredCandidate[],
  enumerationOrder: boolean,
): Array<number | null> {
  const ordered = enumerationOrder
    ? [...scored].sort((a, b) => compareTuples(a.candidate.tuple, b.candidate.tuple))
    : scored
  const curve: Array<number | null> = []
  let best: number | undefined
  for (const entry of ordered) {
    if (entry.score !== undefined && (best === undefined || entry.score > best)) {
      best = entry.score
    }
    curve.push(best ?? null)
  }
  return curve
}

/**
 * Evaluate one fold's train window through the run's search. A
 * grid runs the whole space through the executor's queue at once,
 * as it always has; a sampled search proposes one candidate at a
 * time, because each proposal is conditioned on the scores before
 * it — that conditioning is the entire point of the sampler, and
 * it is why sampled folds cannot use the parallel path.
 *
 * `resumeScored` is a checkpoint's scored set for this fold: a
 * grid evaluates only the candidates it does not carry, and a
 * sampled search replays its observations into a fresh searcher
 * built from the same seed — the searcher is a pure function of
 * (seed, observations in order), so the replay rebuilds the
 * identical proposal state and the next proposal is the one the
 * uninterrupted run would have made. A sequence that does not
 * replay (the search changed between builds) restarts the fold's
 * search from scratch rather than continue from an unprovable
 * state; finished folds are never touched by a restart.
 * `onScored` fires as each NEW candidate is scored, in the order
 * the fold's scored list grows; replayed entries do not fire it.
 */
async function evaluateFold(
  ctx: WfoRunContext,
  executor: WfoExecutor,
  trainCandles: readonly PineCandle[],
  axes: WfoAxes,
  foldIndex: number,
  candidates: readonly WfoCandidate[],
  cancel: WfoCancelFlag,
  noteEvaluation: () => void,
  noteTrial: (
    trials: number,
    best: number | undefined,
    bestClosedTrades: number | undefined,
    trialsTotal: number | undefined,
  ) => void,
  resumeScored: readonly WfoScoredCandidate[] = [],
  onScored: (entry: WfoScoredCandidate) => void = () => {},
  pauseRequested: () => boolean = () => false,
  hooks?: WfoRunHooks,
): Promise<FoldEvaluation> {
  // Starts empty: the sampled path's replay records the stored
  // entries through record() like any new score, and the grid
  // path seeds its resumed entries explicitly below. Seeding here
  // as well would count every replayed entry twice.
  const scored: WfoScoredCandidate[] = []
  const curve: Array<number | null> = []
  let best: number | undefined
  let bestClosedTrades: number | undefined
  const record = (entry: WfoScoredCandidate): void => {
    scored.push(entry)
    if (entry.score !== undefined && (best === undefined || entry.score > best)) {
      best = entry.score
      bestClosedTrades = entry.closedTrades
    }
    curve.push(best ?? null)
  }
  const runCandidate = async (candidate: WfoCandidate): Promise<WfoScoredCandidate> => {
    const run = await executor.run(runRequest(ctx, trainCandles, candidate.inputs))
    noteEvaluation()
    if (!run.ok || hasError(run.value)) {
      return { candidate, score: undefined, closedTrades: 0, errored: true, metrics: null }
    }
    const { score, closedTrades, metrics } = scoreOf(run.value, ctx, trainCandles)
    return { candidate, score, closedTrades, errored: false, metrics }
  }
  if (axes.search === 'grid') {
    scored.push(...resumeScored)
    const resumed = new Set(resumeScored.map((entry) => candidateKey(entry.candidate)))
    const missing = candidates.filter((candidate) => !resumed.has(candidateKey(candidate)))
    // The space runs in batches so a pause request has boundaries
    // inside a grid fold too: a batch in flight finishes and is
    // checkpointed, then the fold holds with the rest unscored.
    // Batching changes nothing about the result — a grid fold's
    // outcome is a property of the scored set, not of timing.
    const BATCH = 16
    let paused = false
    // The trial readout for a grid fold: the scored count moves
    // one batch at a time (the trials inside a batch land
    // together), measured against the whole enumerated space.
    // The best is tracked across the resumed entries and every
    // batch, the way record() tracks it for a sampled search.
    let gridBest: number | undefined
    let gridBestClosedTrades: number | undefined
    const noteGridEntry = (entry: WfoScoredCandidate): void => {
      if (entry.score !== undefined && (gridBest === undefined || entry.score > gridBest)) {
        gridBest = entry.score
        gridBestClosedTrades = entry.closedTrades
      }
    }
    for (const entry of resumeScored) {
      noteGridEntry(entry)
    }
    for (let start = 0; start < missing.length; start += BATCH) {
      if (start > 0 && pauseRequested()) {
        paused = true
        break
      }
      await Promise.all(
        missing.slice(start, start + BATCH).map(async (candidate) => {
          hooks?.onTrialStart?.(foldIndex, candidate)
          const entry = await runCandidate(candidate)
          scored.push(entry)
          noteGridEntry(entry)
          onScored(entry)
          hooks?.onCandidateScored?.(foldIndex, entry)
        }),
      )
      noteTrial(scored.length, gridBest, gridBestClosedTrades, candidates.length)
    }
    // The curve reads in enumeration order, not completion order:
    // convergence is a property of the proposal sequence, and the
    // pool's finish order is timing noise.
    return {
      scored,
      curve: curveFromScored(scored, true),
      exhaustive: true,
      aborted: false,
      paused,
    }
  }
  const searcher = createWfoSearcher({
    kind: axes.search,
    space: {
      dimensions: ctx.config.dimensions,
      baseInputs: ctx.baseInputs,
      exclusions: ctx.config.exclusions,
    },
    budget: axes.budget,
    seed: foldSeed(axes.seed, foldIndex),
  })
  // The fold's trial total, read off the searcher itself: the
  // budget for a sampler, the space size when the search fell
  // back to enumerating it whole.
  const trialsTotal = searcher.plannedTrials
  // Replay before any new proposal: record() rebuilds the scored
  // list, the curve and the best in stored order while observe()
  // rebuilds the searcher's conditioned state.
  for (const stored of resumeScored) {
    const proposed = searcher.next()
    if (proposed === undefined || candidateKey(proposed) !== candidateKey(stored.candidate)) {
      return evaluateFold(
        ctx,
        executor,
        trainCandles,
        axes,
        foldIndex,
        candidates,
        cancel,
        noteEvaluation,
        noteTrial,
        [],
        onScored,
        pauseRequested,
        hooks,
      )
    }
    record(stored)
    searcher.observe(stored.candidate, stored.score, stored.closedTrades)
    noteTrial(scored.length, best, bestClosedTrades, trialsTotal)
  }
  let aborted = false
  let paused = false
  for (;;) {
    if (cancel.cancelled) {
      aborted = true
      break
    }
    // The pause boundary: the previous evaluation is recorded,
    // observed and checkpointed, so holding here loses nothing
    // and the replay on resume proposes the identical next
    // candidate this loop was about to draw.
    if (pauseRequested()) {
      paused = true
      break
    }
    const candidate = searcher.next()
    if (candidate === undefined) {
      break
    }
    hooks?.onTrialStart?.(foldIndex, candidate)
    const entry = await runCandidate(candidate)
    if (entry.errored && cancel.cancelled) {
      aborted = true
      break
    }
    record(entry)
    searcher.observe(candidate, entry.score, entry.closedTrades)
    noteTrial(scored.length, best, bestClosedTrades, trialsTotal)
    onScored(entry)
    hooks?.onCandidateScored?.(foldIndex, entry)
  }
  return { scored, curve, exhaustive: searcher.exhaustive, aborted, paused }
}

export async function runWalkForward(
  ctx: WfoRunContext,
  executor: WfoExecutor,
  onProgress: (progress: WfoProgress) => void,
  cancel: WfoCancelFlag,
  hooks?: WfoRunHooks,
  durability?: WfoDurability,
): Promise<WfoRunOutcome> {
  const startedAt = Date.now()
  const elapsedBaseMs = durability?.elapsedBaseMs ?? 0
  const resume = durability?.resume
  const { config, candles } = ctx
  const axes = resolveWfoAxes(config)
  const built = buildFolds(candles, config.cadence, config.minTrainMonths)
  if (built.status === 'too-short') {
    return err({
      kind: 'too-short',
      spanMonths: built.spanMonths,
      neededMonths: built.neededMonths,
    })
  }
  const audit =
    axes.search === 'grid'
      ? auditSpace(config.dimensions, built.folds.length)
      : auditSearchSpace(config, built.folds.length)
  if (audit.errors.length > 0) {
    return err({ kind: 'space-audit', audit })
  }
  const folds = built.folds
  const candidates = enumerateCandidates(config.dimensions, ctx.baseInputs, (varied) =>
    candidateExcluded(config.exclusions, varied),
  )
  const totalEvaluations = audit.totalEvaluations

  const report = (
    phase: WfoProgress['phase'],
    foldsCompleted: number,
    candidatesCompleted: number,
    probeMs?: number,
    foldTrials?: number,
    bestScore?: number,
    bestClosedTrades?: number,
    foldTrialsTotal?: number,
  ): void => {
    const elapsedMs = elapsedBaseMs + (Date.now() - startedAt)
    onProgress({
      phase,
      foldsCompleted,
      foldsTotal: folds.length,
      candidatesCompleted,
      candidatesTotal: totalEvaluations,
      elapsedMs,
      probeMs,
      estimatedTotalMs:
        probeMs !== undefined
          ? Math.round((probeMs * totalEvaluations) / Math.max(1, ctx.poolSize))
          : undefined,
      foldTrials,
      foldTrialsTotal,
      bestScore,
      bestClosedTrades,
    })
  }

  // Resumed state: everything the checkpoint recorded is state
  // this attempt continues from. The probe timing, the static
  // defaults result and every finished fold are read, never
  // re-measured — that is what makes the resumed run's record
  // equal the uninterrupted run's.
  let probeMs: number | undefined = resume?.probeMs ?? undefined
  let staticSummary: WfoMetricsSummary | undefined = resume?.staticResult ?? undefined
  let staticTradesCount = resume?.staticTrades ?? 0
  let evaluationsDone = resume?.evaluationsDone ?? 0
  const foldRecords: WfoFoldRecord[] = [...(resume?.folds ?? [])]
  const segments: WfoStitchSegment[] = [...(resume?.segments ?? [])]
  const oosCandles: PineCandle[] = []
  let runExhaustive = resume?.runExhaustive ?? false
  for (const foldRecord of foldRecords) {
    oosCandles.push(
      ...candles.filter(
        (candle) => candle.time >= foldRecord.oosStartMs && candle.time <= foldRecord.oosEndMs,
      ),
    )
  }
  const resumeFoldIndex = resume?.currentFoldIndex ?? -1
  const resumeFoldScored: readonly WfoScoredCandidate[] =
    resume !== undefined && resume.currentFoldIndex === resume.folds.length
      ? resume.currentFoldScored
      : []
  const resumeFoldStage = resume?.currentFoldStage ?? 'evaluating'
  const resumeFoldExhaustive = resume?.currentFoldExhaustive ?? false

  let lastCheckpoint: WfoJobCheckpoint | undefined
  const emitCheckpoint = (
    currentFoldIndex: number,
    stage: 'evaluating' | 'evaluated',
    scored: readonly WfoScoredCandidate[],
    exhaustive: boolean,
  ): void => {
    lastCheckpoint = {
      probeMs: probeMs ?? null,
      staticResult: staticSummary ?? null,
      staticTrades: staticTradesCount,
      evaluationsDone,
      folds: [...foldRecords],
      segments: [...segments],
      currentFoldIndex,
      currentFoldStage: stage,
      currentFoldScored: [...scored],
      currentFoldExhaustive: exhaustive,
      runExhaustive,
    }
    durability?.onCheckpoint?.(lastCheckpoint)
  }
  const pauseOutcome = (): WfoRunOutcome | undefined =>
    durability?.pauseFlag?.requested === true && lastCheckpoint !== undefined
      ? { kind: 'paused', checkpoint: lastCheckpoint }
      : undefined

  if (probeMs === undefined) {
    // The probe times the defaults candidate over the longest train
    // window, so the estimate is measured on this device, not promised.
    const lastFold = folds[folds.length - 1] as WfoFold
    const probeCandles = candles.filter((candle) => candle.time < lastFold.boundaryMs)
    report('probe', 0, 0)
    const probeStart = Date.now()
    const probe = await executor.run(runRequest(ctx, probeCandles, ctx.baseInputs))
    if (!probe.ok) {
      return err({ kind: 'probe-failed', message: probe.error.message })
    }
    probeMs = Date.now() - probeStart
    if (hasError(probe.value)) {
      const message = probe.value.errors.find((error) => error.severity === 'error')?.message
      return err({ kind: 'probe-failed', message: message ?? 'The strategy failed to run.' })
    }
    evaluationsDone += 1
    report('probe', 0, evaluationsDone, probeMs)
    emitCheckpoint(-1, 'evaluating', [], false)
    const paused = pauseOutcome()
    if (paused !== undefined) {
      return paused
    }
  }

  if (staticSummary === undefined) {
    // The static defaults result: one run over the full window, its own
    // class beside the walk-forward record, never merged into it.
    const staticRun = await executor.run(runRequest(ctx, candles, ctx.baseInputs))
    evaluationsDone += 1
    if (!staticRun.ok || hasError(staticRun.value)) {
      const message = !staticRun.ok
        ? staticRun.error.message
        : staticRun.value.errors.find((error) => error.severity === 'error')?.message
      return err({ kind: 'probe-failed', message: message ?? 'The strategy failed to run.' })
    }
    const staticMetrics = computeStrategyMetrics(staticRun.value, {
      timeframe: ctx.appTimeframe,
      candles,
    })
    staticSummary = toMetricsSummary(staticMetrics)
    staticTradesCount = staticMetrics.totalTrades
    report('static', 0, evaluationsDone, probeMs)
    emitCheckpoint(-1, 'evaluating', [], false)
    const paused = pauseOutcome()
    if (paused !== undefined) {
      return paused
    }
  } else {
    report('static', foldRecords.length, evaluationsDone, probeMs)
  }
  const staticResult = staticSummary

  for (const fold of folds) {
    if (fold.index < foldRecords.length) {
      continue
    }
    if (cancel.cancelled) {
      break
    }
    const pausedBeforeFold = pauseOutcome()
    if (pausedBeforeFold !== undefined) {
      return pausedBeforeFold
    }
    const oosBars = candles.filter(
      (candle) => candle.time >= fold.boundaryMs && candle.time < fold.oosEndExclusiveMs,
    )
    oosCandles.push(...oosBars)
    const baseRecord = {
      index: fold.index,
      trainStartMs: fold.trainStartMs,
      trainEndMs: fold.boundaryMs,
      oosStartMs: fold.boundaryMs,
      oosEndMs: fold.oosLastBarMs,
      partial: fold.partial,
    }
    if (fold.trainBarCount < config.minTrainBars) {
      foldRecords.push({
        ...baseRecord,
        candidateCount: candidates.length,
        candidatesErrored: 0,
        winnerInputs: null,
        winnerVaried: {},
        trainScore: null,
        gate: 'train-too-short',
        oos: null,
        funding: null,
        trades: [],
      })
      segments.push({ kind: 'flat', barTimes: oosBars.map((candle) => candle.time) })
      report('fold', foldRecords.length, evaluationsDone, probeMs)
      emitCheckpoint(-1, 'evaluating', [], false)
      continue
    }

    const trainCandles = candles.filter((candle) => candle.time < fold.boundaryMs)
    let evaluation: FoldEvaluation
    if (
      fold.index === resumeFoldIndex &&
      resumeFoldStage === 'evaluated' &&
      resumeFoldScored.length > 0
    ) {
      // The fold's search finished in a previous attempt; only its
      // out-of-sample run remains. The curve is rebuilt from the
      // scored set the way the live evaluation built it.
      evaluation = {
        scored: [...resumeFoldScored],
        curve: curveFromScored(resumeFoldScored, axes.search === 'grid'),
        exhaustive: resumeFoldExhaustive,
        aborted: false,
        paused: false,
      }
    } else {
      const foldScored: WfoScoredCandidate[] =
        fold.index === resumeFoldIndex ? [...resumeFoldScored] : []
      evaluation = await evaluateFold(
        ctx,
        executor,
        trainCandles,
        axes,
        fold.index,
        candidates,
        cancel,
        () => {
          evaluationsDone += 1
        },
        (trials, best, bestClosedTrades, trialsTotal) => {
          report(
            'fold',
            foldRecords.length,
            evaluationsDone,
            probeMs,
            trials,
            best,
            bestClosedTrades,
            trialsTotal,
          )
        },
        foldScored,
        (entry) => {
          foldScored.push(entry)
          emitCheckpoint(fold.index, 'evaluating', foldScored, false)
        },
        () => durability?.pauseFlag?.requested === true,
        hooks,
      )
      if (evaluation.paused) {
        emitCheckpoint(fold.index, 'evaluating', evaluation.scored, evaluation.exhaustive)
        return { kind: 'paused', checkpoint: lastCheckpoint as WfoJobCheckpoint }
      }
      if (!evaluation.aborted) {
        if (axes.search !== 'grid' && evaluation.exhaustive) {
          runExhaustive = true
        }
        emitCheckpoint(fold.index, 'evaluated', evaluation.scored, evaluation.exhaustive)
      }
    }
    if (evaluation.aborted) {
      break
    }
    if (axes.search !== 'grid' && evaluation.exhaustive) {
      runExhaustive = true
    }
    const scored = evaluation.scored
    const errored = scored.filter((entry) => entry.errored).length
    const selection = selectWinner(scored, config.score, config.gate)
    const best = selection.best
    if (selection.outcome !== 'selected' || best === undefined) {
      foldRecords.push({
        ...baseRecord,
        candidateCount: scored.length,
        candidatesErrored: errored,
        curve: evaluation.curve,
        ...trialFields(scored),
        winnerInputs: best?.candidate.inputs ?? null,
        winnerVaried: best?.candidate.varied ?? {},
        trainScore: best?.score ?? null,
        gate:
          selection.outcome === 'gate-blocked'
            ? 'blocked'
            : selection.outcome === 'score-undefined'
              ? 'score-undefined'
              : 'failed',
        oos: null,
        funding: null,
        trades: [],
      })
      // The record's winnerInputs are the fold's apply target
      // even when the gate kept the fold unmeasured (that is
      // what the finish applied before live-apply, and the end
      // state must not change): a fold that produced a best
      // candidate hears the live-apply hook with it.
      if (best !== undefined) {
        hooks?.onFoldWinner?.(fold.index, best.candidate.inputs)
      }
      segments.push({ kind: 'flat', barTimes: oosBars.map((candle) => candle.time) })
      report('fold', foldRecords.length, evaluationsDone, probeMs)
      emitCheckpoint(-1, 'evaluating', [], false)
      continue
    }

    const oosCandlesSlice = candles.filter((candle) => candle.time < fold.oosEndExclusiveMs)
    const oosRun = await executor.run(runRequest(ctx, oosCandlesSlice, best.candidate.inputs))
    evaluationsDone += 1
    if (!oosRun.ok || hasError(oosRun.value)) {
      if (cancel.cancelled) {
        break
      }
      foldRecords.push({
        ...baseRecord,
        candidateCount: scored.length,
        candidatesErrored: errored,
        curve: evaluation.curve,
        ...trialFields(scored),
        winnerInputs: best.candidate.inputs,
        winnerVaried: best.candidate.varied,
        trainScore: best.score ?? null,
        gate: 'failed',
        oos: null,
        funding: null,
        trades: [],
      })
      // The fold still selected its winner; the live-apply hook
      // hears it even though the winner's OOS run failed.
      hooks?.onFoldWinner?.(fold.index, best.candidate.inputs)
      segments.push({ kind: 'flat', barTimes: oosBars.map((candle) => candle.time) })
      report('fold', foldRecords.length, evaluationsDone, probeMs)
      emitCheckpoint(-1, 'evaluating', [], false)
      continue
    }
    const window: TesterRangeWindow = {
      startMs: fold.boundaryMs,
      endMs: fold.oosLastBarMs,
      isFull: false,
    }
    const windowed = filterResultToWindow(oosRun.value, window)
    const oosMetrics = computeStrategyMetrics(windowed, {
      timeframe: ctx.appTimeframe,
      candles: oosBars,
    })
    foldRecords.push({
      ...baseRecord,
      candidateCount: scored.length,
      candidatesErrored: errored,
      curve: evaluation.curve,
      ...trialFields(scored),
      winnerInputs: best.candidate.inputs,
      winnerVaried: best.candidate.varied,
      trainScore: best.score ?? null,
      gate: config.gate ? 'passed' : 'off',
      oos: toMetricsSummary(oosMetrics),
      funding: null,
      trades: windowed.trades,
    })
    // The fold is complete and its winner is known: the
    // live-apply hook hears it now, before the next fold starts,
    // so the instance's settings carry this fold's winner while
    // the remaining folds still search from the same base.
    hooks?.onFoldWinner?.(fold.index, best.candidate.inputs)
    segments.push({
      kind: 'measured',
      equity: oosRun.value.equity,
      startMs: fold.boundaryMs,
      endExclusiveMs: fold.oosEndExclusiveMs,
      barTimes: oosBars.map((candle) => candle.time),
    })
    report('fold', foldRecords.length, evaluationsDone, probeMs)
    emitCheckpoint(-1, 'evaluating', [], false)
  }

  const stitchedEquity = stitchFolds(segments, ctx.initialCapital)
  const stitchedTrades = foldRecords.flatMap((fold) => fold.trades)
  const stitchedMetrics = computeStrategyMetrics(emptyResult(stitchedTrades, stitchedEquity), {
    timeframe: ctx.appTimeframe,
    candles: oosCandles,
  })
  report('stitched', foldRecords.length, evaluationsDone, probeMs)

  const first = candles[0]
  const last = candles[candles.length - 1]
  const configHash = await wfoConfigHash(config, {
    scriptSource: ctx.source,
    symbol: ctx.symbol,
    timeframe: ctx.timeframe,
    firstBarMs: first?.time ?? 0,
    lastBarMs: last?.time ?? 0,
    barCount: candles.length,
  })
  return ok({
    configHash,
    createdAtMs: Date.now(),
    strategyTitle: ctx.strategyTitle,
    scriptSourceHash: await sha256Hex(ctx.source),
    symbol: ctx.symbol,
    timeframe: ctx.timeframe,
    dataSource: ctx.dataSource,
    dataStartMs: first?.time ?? 0,
    dataEndMs: built.effectiveEndMs,
    barCount: candles.length,
    config,
    baseInputs: ctx.baseInputs,
    coverage: cancel.cancelled ? 'cancelled' : 'complete',
    foldsTotal: folds.length,
    folds: foldRecords,
    stitchedEquity,
    stitchedTrades,
    stitched: toMetricsSummary(stitchedMetrics),
    staticResult,
    staticTrades: staticTradesCount,
    funding: { total: null, foldsCovered: 0, foldsTotal: foldRecords.length },
    device: {
      poolSize: ctx.poolSize,
      probeMs: probeMs ?? 0,
      wallMs: elapsedBaseMs + (Date.now() - startedAt),
    },
    droppedTail: built.droppedTail,
    ...(runExhaustive ? { exhaustive: true } : {}),
  })
}

/**
 * The single-window run: one search over the full selected range,
 * no folds and no out-of-sample segment. The record keeps the
 * walk-forward shape (one fold whose train window is the range)
 * so storage, display and export treat both validations alike,
 * but the fold's gate reads "off" and its OOS stays null — the
 * axes in the config are what label this a candidate, and nothing
 * in the record may read as a validation it never had.
 */
export async function runSingleWindow(
  ctx: WfoRunContext,
  executor: WfoExecutor,
  onProgress: (progress: WfoProgress) => void,
  cancel: WfoCancelFlag,
  hooks?: WfoRunHooks,
  durability?: WfoDurability,
): Promise<WfoRunOutcome> {
  const startedAt = Date.now()
  const elapsedBaseMs = durability?.elapsedBaseMs ?? 0
  const resume = durability?.resume
  const { config, candles } = ctx
  const axes = resolveWfoAxes(config)
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (first === undefined || last === undefined) {
    return err({ kind: 'too-short', spanMonths: 0, neededMonths: 0 })
  }
  const audit =
    axes.search === 'grid' ? auditSpace(config.dimensions, 1) : auditSearchSpace(config, 1)
  if (audit.errors.length > 0) {
    return err({ kind: 'space-audit', audit })
  }
  const totalEvaluations = audit.totalEvaluations
  let evaluationsDone = resume?.evaluationsDone ?? 0
  const report = (
    phase: WfoProgress['phase'],
    candidatesCompleted: number,
    probeMs?: number,
    foldTrials?: number,
    bestScore?: number,
    bestClosedTrades?: number,
    foldTrialsTotal?: number,
  ): void => {
    const elapsedMs = elapsedBaseMs + (Date.now() - startedAt)
    onProgress({
      phase,
      foldsCompleted: phase === 'stitched' ? 1 : 0,
      foldsTotal: 1,
      candidatesCompleted,
      candidatesTotal: totalEvaluations,
      elapsedMs,
      probeMs,
      estimatedTotalMs:
        probeMs !== undefined
          ? Math.round((probeMs * totalEvaluations) / Math.max(1, ctx.poolSize))
          : undefined,
      foldTrials,
      foldTrialsTotal,
      bestScore,
      bestClosedTrades,
    })
  }

  let probeMs: number | undefined = resume?.probeMs ?? undefined
  let staticSummary: WfoMetricsSummary | undefined = resume?.staticResult ?? undefined
  let staticTradesCount = resume?.staticTrades ?? 0
  let lastCheckpoint: WfoJobCheckpoint | undefined
  const emitCheckpoint = (
    stage: 'evaluating' | 'evaluated',
    scored: readonly WfoScoredCandidate[],
    exhaustive: boolean,
  ): void => {
    lastCheckpoint = {
      probeMs: probeMs ?? null,
      staticResult: staticSummary ?? null,
      staticTrades: staticTradesCount,
      evaluationsDone,
      folds: [],
      segments: [],
      currentFoldIndex: 0,
      currentFoldStage: stage,
      currentFoldScored: [...scored],
      currentFoldExhaustive: exhaustive,
      runExhaustive: false,
    }
    durability?.onCheckpoint?.(lastCheckpoint)
  }

  if (staticSummary === undefined) {
    // The probe times the defaults over the full window; for a
    // single window that run IS the static defaults result (same
    // window, same inputs), so it is measured once and read as both.
    report('probe', 0)
    const probeStart = Date.now()
    const probe = await executor.run(runRequest(ctx, candles, ctx.baseInputs))
    evaluationsDone += 1
    if (!probe.ok) {
      return err({ kind: 'probe-failed', message: probe.error.message })
    }
    probeMs = Date.now() - probeStart
    if (hasError(probe.value)) {
      const message = probe.value.errors.find((error) => error.severity === 'error')?.message
      return err({ kind: 'probe-failed', message: message ?? 'The strategy failed to run.' })
    }
    const staticMetrics = computeStrategyMetrics(probe.value, {
      timeframe: ctx.appTimeframe,
      candles,
    })
    staticSummary = toMetricsSummary(staticMetrics)
    staticTradesCount = staticMetrics.totalTrades
    report('static', evaluationsDone, probeMs)
    emitCheckpoint('evaluating', [], false)
    if (durability?.pauseFlag?.requested === true) {
      return { kind: 'paused', checkpoint: lastCheckpoint as WfoJobCheckpoint }
    }
  } else {
    report('static', evaluationsDone, probeMs)
  }
  const staticResult = staticSummary

  const candidates = enumerateCandidates(config.dimensions, ctx.baseInputs, (varied) =>
    candidateExcluded(config.exclusions, varied),
  )
  let evaluation: FoldEvaluation
  if (resume?.currentFoldStage === 'evaluated' && resume.currentFoldScored.length > 0) {
    evaluation = {
      scored: [...resume.currentFoldScored],
      curve: curveFromScored(resume.currentFoldScored, axes.search === 'grid'),
      exhaustive: resume.currentFoldExhaustive,
      aborted: false,
      paused: false,
    }
  } else {
    const foldScored: WfoScoredCandidate[] = [...(resume?.currentFoldScored ?? [])]
    evaluation = await evaluateFold(
      ctx,
      executor,
      candles,
      axes,
      0,
      candidates,
      cancel,
      () => {
        evaluationsDone += 1
      },
      (trials, best, bestClosedTrades, trialsTotal) => {
        report('fold', evaluationsDone, probeMs, trials, best, bestClosedTrades, trialsTotal)
      },
      foldScored,
      (entry) => {
        foldScored.push(entry)
        emitCheckpoint('evaluating', foldScored, false)
      },
      () => durability?.pauseFlag?.requested === true,
      hooks,
    )
    if (evaluation.paused) {
      emitCheckpoint('evaluating', evaluation.scored, evaluation.exhaustive)
      return { kind: 'paused', checkpoint: lastCheckpoint as WfoJobCheckpoint }
    }
    if (!evaluation.aborted) {
      emitCheckpoint('evaluated', evaluation.scored, evaluation.exhaustive)
    }
  }
  // A cancel that landed during the search — including in its
  // final moments, as the last candidate scored — ends the run
  // here. The winner re-run below would be issued to a pool the
  // cancel has already terminated, and a record built from it is
  // not the cancel's promise anyway: the instance keeps the best
  // set the search actually found, applied live through the
  // hooks as it was scored, and the run reports itself as
  // cancelled. Settling here, as an outcome rather than a step
  // the caller must survive, is what keeps the finish boundary
  // from stranding the panel (2026-12-31).
  if (cancel.cancelled || evaluation.aborted) {
    return err({ kind: 'cancelled' })
  }
  const selection = selectWinner(evaluation.scored, config.score, false)
  const best = selection.best
  if (selection.outcome === 'failed' || best === undefined) {
    return err({ kind: 'probe-failed', message: 'No candidate could be scored.' })
  }
  // The winner is re-run once for its full result: the search kept
  // only its score, and the record needs the trades and the equity.
  const winnerRun = await executor.run(runRequest(ctx, candles, best.candidate.inputs))
  evaluationsDone += 1
  if (!winnerRun.ok || hasError(winnerRun.value)) {
    const message = !winnerRun.ok
      ? winnerRun.error.message
      : winnerRun.value.errors.find((error) => error.severity === 'error')?.message
    return err({ kind: 'probe-failed', message: message ?? 'The winning candidate failed to run.' })
  }
  const winnerMetrics = metricsOf(winnerRun.value, ctx, candles)
  const errored = evaluation.scored.filter((entry) => entry.errored).length
  const foldRecord: WfoFoldRecord = {
    index: 0,
    trainStartMs: first.time,
    trainEndMs: last.time,
    oosStartMs: last.time,
    oosEndMs: last.time,
    candidateCount: evaluation.scored.length,
    candidatesErrored: errored,
    curve: evaluation.curve,
    ...trialFields(evaluation.scored),
    winnerInputs: best.candidate.inputs,
    winnerVaried: best.candidate.varied,
    trainScore: best.score ?? null,
    gate: 'off',
    oos: null,
    funding: null,
    trades: winnerRun.value.trades,
    partial: false,
  }
  report('stitched', evaluationsDone, probeMs)
  const configHash = await wfoConfigHash(config, {
    scriptSource: ctx.source,
    symbol: ctx.symbol,
    timeframe: ctx.timeframe,
    firstBarMs: first.time,
    lastBarMs: last.time,
    barCount: candles.length,
  })
  return ok({
    configHash,
    createdAtMs: Date.now(),
    strategyTitle: ctx.strategyTitle,
    scriptSourceHash: await sha256Hex(ctx.source),
    symbol: ctx.symbol,
    timeframe: ctx.timeframe,
    dataSource: ctx.dataSource,
    dataStartMs: first.time,
    dataEndMs: last.time,
    barCount: candles.length,
    config,
    baseInputs: ctx.baseInputs,
    coverage: cancel.cancelled || evaluation.aborted ? 'cancelled' : 'complete',
    foldsTotal: 1,
    folds: [foldRecord],
    stitchedEquity: winnerRun.value.equity,
    stitchedTrades: winnerRun.value.trades,
    stitched: toMetricsSummary(winnerMetrics),
    staticResult,
    staticTrades: staticTradesCount,
    funding: { total: null, foldsCovered: 0, foldsTotal: 0 },
    device: {
      poolSize: ctx.poolSize,
      probeMs: probeMs ?? 0,
      wallMs: elapsedBaseMs + (Date.now() - startedAt),
    },
    droppedTail: false,
    ...(axes.search !== 'grid' && evaluation.exhaustive ? { exhaustive: true } : {}),
  })
}
/**
 * Fill in per-fold funding after the fact, from the same fetched
 * history the tester uses. A fold whose trades are not fully covered
 * reports null; the stitched total is null unless every measured
 * fold is covered, with the covered count carried beside it.
 */
export function attachWfoFunding(
  record: WfoRunRecord,
  points: readonly FundingRatePoint[],
  candles: readonly PineCandle[],
  range: FundingRange,
): WfoRunRecord {
  let covered = 0
  let measured = 0
  let total = 0
  const folds = record.folds.map((fold) => {
    if (fold.oos === null) {
      return fold
    }
    measured += 1
    const report = computeFundingReport(fold.trades, points, candles, range)
    if (report.total === null) {
      return { ...fold, funding: null }
    }
    covered += 1
    total += report.total
    return { ...fold, funding: report.total }
  })
  return {
    ...record,
    folds,
    funding: {
      total: measured > 0 && covered === measured ? total : null,
      foldsCovered: covered,
      foldsTotal: measured,
    },
  }
}

/**
 * The R5 static pair for one boolean: two full-window runs at the
 * defaults point, pooled over the whole window. Undefined when either
 * run cannot be scored with the run's score (an undefined Calmar is
 * not a number a record may carry).
 */
/**
 * One extra evaluation for the Community Best upload: the
 * reigning champion's inputs over exactly the candles given —
 * the finished run's own data window — scored with the window
 * STERN (the title's score kind, whatever the run itself optimised
 * for). The same evaluation path as any other backtest of the
 * script: the pool executor runs the request, the metrics come
 * from the run's own result. Undefined when the evaluation fails
 * or errors — the caller then uploads without a rescore and the
 * server falls back to its window-compatibility rule.
 */
export async function evaluateInputsWindowStern(
  ctx: WfoRunContext,
  executor: WfoExecutor,
  candles: readonly PineCandle[],
  inputs: Readonly<Record<string, PineInputValue>>,
): Promise<number | undefined> {
  const result = await executor.run(runRequest(ctx, candles, inputs))
  if (!result.ok || hasError(result.value)) {
    return undefined
  }
  return metricsOf(result.value, ctx, candles).sternScore
}

export async function runBooleanPair(
  ctx: WfoRunContext,
  executor: WfoExecutor,
  inputId: string,
): Promise<{ onScore: number; offScore: number; delta: number } | undefined> {
  const on = await executor.run(
    runRequest(ctx, ctx.candles, { ...ctx.baseInputs, [inputId]: true }),
  )
  const off = await executor.run(
    runRequest(ctx, ctx.candles, { ...ctx.baseInputs, [inputId]: false }),
  )
  if (!on.ok || !off.ok || hasError(on.value) || hasError(off.value)) {
    return undefined
  }
  const onScore = scoreOf(on.value, ctx, ctx.candles).score
  const offScore = scoreOf(off.value, ctx, ctx.candles).score
  if (onScore === undefined || offScore === undefined) {
    return undefined
  }
  return { onScore, offScore, delta: onScore - offScore }
}
