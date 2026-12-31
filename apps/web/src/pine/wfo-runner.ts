import { err, ok, type Result } from 'super-result'

import type { FundingRatePoint } from '@dachart/shared/api-types.js'

import { computeFundingReport } from '@dachart/shared/funding.js'

import { type FundingRange } from '@dachart/shared/funding-range.js'

import { PINE_PROTOCOL_VERSION, type PineInputValue } from '@dachart/shared/pine.js'

import { type PineCandle } from '@dachart/shared/pine-candle.js'

import { type PineRunRequest } from '@dachart/shared/pine-run-request.js'

import { type PineRunResult } from '@dachart/shared/pine-run-result.js'

import { computeStrategyMetrics } from '@dachart/shared/strategy-metrics-helpers.js'

import { filterResultToWindow } from '@dachart/shared/tester-range.js'

import { type TesterRangeWindow } from '@dachart/shared/tester-range-window.js'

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
  type WfoStitchSegment,
} from '@dachart/shared/wfo.js'

import { type WfoCandidate } from '@dachart/shared/wfo-candidate.js'

import { type WfoFold } from '@dachart/shared/wfo-fold.js'

import { type WfoFoldRecord } from '@dachart/shared/wfo-fold-record.js'

import { resolveWfoAxes } from '@dachart/shared/wfo-axes-helpers.js'
import { type WfoAxes } from '@dachart/shared/wfo-axes.js'

import { auditSearchSpace } from '@dachart/shared/wfo-search-audit.js'

import { createWfoSearcher } from '@dachart/shared/wfo-search.js'

import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.js'

import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.js'

import { type WfoSpaceAudit } from '@dachart/shared/wfo-space-audit.js'

import { type WfoRunContext } from './wfo-run-context.js'

import { type WfoRunHooks } from './wfo-run-hooks.js'

import { type WfoExecutor } from './wfo-executor.js'

import { type WfoProgress } from './wfo-progress.js'

import { type WfoCancelFlag } from './wfo-cancel-flag.js'

export type WfoRunError =
  | { readonly kind: 'too-short'; readonly spanMonths: number; readonly neededMonths: number }
  | { readonly kind: 'space-audit'; readonly audit: WfoSpaceAudit }
  | { readonly kind: 'probe-failed'; readonly message: string }
  | { readonly kind: 'cancelled' }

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
  }
}

function hasError(result: PineRunResult): boolean {
  return result.errors.some((error) => error.severity === 'error')
}

function scoreOf(
  result: PineRunResult,
  ctx: WfoRunContext,
  candles: readonly PineCandle[],
): {
  score: number | undefined
  closedTrades: number
} {
  const metrics = computeStrategyMetrics(result, { timeframe: ctx.appTimeframe, candles })
  return {
    score: ctx.config.score === 'stern' ? metrics.sternScore : metrics.calmarRatio,
    closedTrades: metrics.totalTrades,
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
  readonly curve: readonly (number | null)[]
  readonly exhaustive: boolean
  readonly aborted: boolean
}

/**
 * Evaluate one fold's train window through the run's search. A
 * grid runs the whole space through the executor's queue at once,
 * as it always has; a sampled search proposes one candidate at a
 * time, because each proposal is conditioned on the scores before
 * it — that conditioning is the entire point of the sampler, and
 * it is why sampled folds cannot use the parallel path.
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
  ) => void,
  hooks?: WfoRunHooks,
): Promise<FoldEvaluation> {
  const scored: WfoScoredCandidate[] = []
  const curve: (number | null)[] = []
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
      return { candidate, score: undefined, closedTrades: 0, errored: true }
    }
    const { score, closedTrades } = scoreOf(run.value, ctx, trainCandles)
    return { candidate, score, closedTrades, errored: false }
  }
  if (axes.search === 'grid') {
    await Promise.all(
      candidates.map(async (candidate) => {
        hooks?.onTrialStart?.(foldIndex, candidate)
        const entry = await runCandidate(candidate)
        scored.push(entry)
        hooks?.onCandidateScored?.(foldIndex, entry)
      }),
    )
    // The curve reads in enumeration order, not completion order:
    // convergence is a property of the proposal sequence, and the
    // pool's finish order is timing noise.
    let gridBest: number | undefined
    for (const entry of [...scored].sort((a, b) =>
      compareTuples(a.candidate.tuple, b.candidate.tuple),
    )) {
      if (entry.score !== undefined && (gridBest === undefined || entry.score > gridBest)) {
        gridBest = entry.score
      }
      curve.push(gridBest ?? null)
    }
    return { scored, curve, exhaustive: true, aborted: false }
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
  let aborted = false
  for (;;) {
    if (cancel.cancelled) {
      aborted = true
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
    noteTrial(scored.length, best, bestClosedTrades)
    hooks?.onCandidateScored?.(foldIndex, entry)
  }
  return { scored, curve, exhaustive: searcher.exhaustive, aborted }
}

export async function runWalkForward(
  ctx: WfoRunContext,
  executor: WfoExecutor,
  onProgress: (progress: WfoProgress) => void,
  cancel: WfoCancelFlag,
  hooks?: WfoRunHooks,
): Promise<Result<WfoRunRecord, WfoRunError>> {
  const startedAt = Date.now()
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
  ): void => {
    const elapsedMs = Date.now() - startedAt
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
      bestScore,
      bestClosedTrades,
    })
  }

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
  const probeMs = Date.now() - probeStart
  if (hasError(probe.value)) {
    const message = probe.value.errors.find((error) => error.severity === 'error')?.message
    return err({ kind: 'probe-failed', message: message ?? 'The strategy failed to run.' })
  }
  let evaluationsDone = 1
  report('probe', 0, evaluationsDone, probeMs)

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
  report('static', 0, evaluationsDone, probeMs)

  const foldRecords: WfoFoldRecord[] = []
  const segments: WfoStitchSegment[] = []
  const oosCandles: PineCandle[] = []
  let runExhaustive = false

  for (const fold of folds) {
    if (cancel.cancelled) {
      break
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
      continue
    }

    const trainCandles = candles.filter((candle) => candle.time < fold.boundaryMs)
    const evaluation = await evaluateFold(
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
      (trials, best, bestClosedTrades) => {
        report('fold', foldRecords.length, evaluationsDone, probeMs, trials, best, bestClosedTrades)
      },
      hooks,
    )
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
    coverage: cancel.cancelled ? 'cancelled' : 'complete',
    foldsTotal: folds.length,
    folds: foldRecords,
    stitchedEquity,
    stitchedTrades,
    stitched: toMetricsSummary(stitchedMetrics),
    staticResult: toMetricsSummary(staticMetrics),
    staticTrades: staticMetrics.totalTrades,
    funding: { total: null, foldsCovered: 0, foldsTotal: foldRecords.length },
    device: { poolSize: ctx.poolSize, probeMs, wallMs: Date.now() - startedAt },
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
): Promise<Result<WfoRunRecord, WfoRunError>> {
  const startedAt = Date.now()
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
  let evaluationsDone = 0
  const report = (
    phase: WfoProgress['phase'],
    candidatesCompleted: number,
    probeMs?: number,
    foldTrials?: number,
    bestScore?: number,
    bestClosedTrades?: number,
  ): void => {
    const elapsedMs = Date.now() - startedAt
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
      bestScore,
      bestClosedTrades,
    })
  }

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
  const probeMs = Date.now() - probeStart
  if (hasError(probe.value)) {
    const message = probe.value.errors.find((error) => error.severity === 'error')?.message
    return err({ kind: 'probe-failed', message: message ?? 'The strategy failed to run.' })
  }
  const staticMetrics = computeStrategyMetrics(probe.value, {
    timeframe: ctx.appTimeframe,
    candles,
  })
  report('static', evaluationsDone, probeMs)

  const candidates = enumerateCandidates(config.dimensions, ctx.baseInputs, (varied) =>
    candidateExcluded(config.exclusions, varied),
  )
  const evaluation = await evaluateFold(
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
    (trials, best, bestClosedTrades) => {
      report('fold', evaluationsDone, probeMs, trials, best, bestClosedTrades)
    },
    hooks,
  )
  // A cancel that landed during the search — including in its
  // final moments, as the last candidate scored — ends the run
  // here. The winner re-run below would be issued to a pool the
  // cancel has already terminated, and a record built from it is
  // not the cancel's promise anyway: the caller applies the best
  // set the search actually found, tracked live through the
  // hooks, and reports the run as cancelled. Settling here, as an
  // outcome rather than a step the caller must survive, is what
  // keeps the finish boundary from stranding the panel
  // (2026-12-31).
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
  const winnerMetrics = computeStrategyMetrics(winnerRun.value, {
    timeframe: ctx.appTimeframe,
    candles,
  })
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
    coverage: cancel.cancelled || evaluation.aborted ? 'cancelled' : 'complete',
    foldsTotal: 1,
    folds: [foldRecord],
    stitchedEquity: winnerRun.value.equity,
    stitchedTrades: winnerRun.value.trades,
    stitched: toMetricsSummary(winnerMetrics),
    staticResult: toMetricsSummary(staticMetrics),
    staticTrades: staticMetrics.totalTrades,
    funding: { total: null, foldsCovered: 0, foldsTotal: 0 },
    device: { poolSize: ctx.poolSize, probeMs, wallMs: Date.now() - startedAt },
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
