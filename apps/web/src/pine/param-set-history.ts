import { type CommunityBestView } from '@dachart/shared/community-best-view.interface.js'
import { type PineInputValue } from '@dachart/shared/pine-input-value.type.js'
import { type PineInputView } from '@dachart/shared/pine-input-view.interface.js'
import { type ParamSetRunView } from '@dachart/shared/param-set-run-view.interface.js'
import { type ParamSetView } from '@dachart/shared/param-set-view.interface.js'
import { type SaveNamedParamSetRequest } from '@dachart/shared/save-named-param-set-request.js'
import { type SaveParamRunRequest } from '@dachart/shared/save-param-run-request.js'
import { resolveWfoAxes } from '@dachart/shared/wfo-axes-helpers.js'
import { type WfoPersistedTrial } from '@dachart/shared/wfo-persisted-trial.interface.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.interface.js'

import { type AppliedParamSet } from './applied-param-set.interface.js'
import { type RunMarketContext } from './run-market-context.interface.js'
import { applyTargetForRecord } from './wfo-apply.js'
import { reconstructTrialInputs } from './wfo-trial-retention.js'

/** The app spelling of a Pine timeframe: run records store the
 * Pine spelling ("60"), origin labels speak the app's ("1h").
 * The exact inverse of toPineTimeframe; an unknown spelling
 * passes through unchanged rather than vanishing from the label. */
export function appTimeframeForPine(pineTimeframe: string): string {
  switch (pineTimeframe) {
    case '1':
      return '1m'
    case '3':
      return '3m'
    case '5':
      return '5m'
    case '15':
      return '15m'
    case '30':
      return '30m'
    case '60':
      return '1h'
    case '120':
      return '2h'
    case '180':
      return '3h'
    case '240':
      return '4h'
    case '360':
      return '6h'
    case '720':
      return '12h'
    case 'D':
      return '1d'
    case 'W':
      return '1w'
    case 'M':
      return '1M'
    default:
      return pineTimeframe
  }
}

/**
 * The history payload of a finished run, or undefined when the
 * run has nothing to store: a cancelled run is not a completed
 * run, and a run whose apply target is empty (no fold produced a
 * winner) has no winner set to keep. Winner-only is enforced
 * here, at the one place payloads are built — the endpoint
 * itself never sees a non-winner. The winner is the apply
 * target, by the same rule as the live-apply stream: a
 * single-window search's best set, a walk-forward run's final
 * fold winner. Score and trade count are the winner's own,
 * read the way the best card reads them.
 */
export function paramRunFromRecord(
  record: WfoRunRecord,
  market?: RunMarketContext,
): SaveParamRunRequest | undefined {
  if (record.coverage !== 'complete') {
    return undefined
  }
  const target = applyTargetForRecord(record)
  if (target === undefined) {
    return undefined
  }
  const validation = resolveWfoAxes(record.config).validation
  const fold =
    validation === 'single-window' ? record.folds[0] : record.folds[record.folds.length - 1]
  if (fold === undefined) {
    return undefined
  }
  const winnerTrial = fold.trials?.find(
    (trial) => JSON.stringify(trial.varied) === JSON.stringify(fold.winnerVaried),
  )
  const winnerMetrics = winnerTrial?.metrics
  // The Community Best fields: the market in the server's
  // vocabulary (the caller's candle-derived mapping wins; the
  // record's own source only names funding-served markets, so it
  // is the fallback, and the record's symbol already is the
  // prefix-free symbol id), the run identity's data window, and
  // the winner's display metrics. A walk-forward run also sends
  // its stitched out-of-sample window STERN — the runner computes
  // it over the folds' stitched OOS equity (record.stitched), and
  // it is the only score a walk-forward winner may hold a title
  // with; the stored `score` above stays the final fold's train
  // score, exactly as the personal history has always read it.
  const exchange = market?.exchange ?? (record.dataSource !== '' ? record.dataSource : undefined)
  const netProfitPct = winnerMetrics?.netProfitPct ?? record.stitched.netProfitPct
  const maxDrawdownPct = winnerMetrics?.maxDrawdownPct ?? record.stitched.maxDrawdownPct
  return {
    runKey: `${record.configHash}@${record.createdAtMs}`,
    scriptKey: record.scriptSourceHash,
    scriptTitle: record.strategyTitle,
    runType: validation === 'single-window' ? 'optimisation' : 'walk-forward',
    symbol: record.symbol,
    timeframe: appTimeframeForPine(record.timeframe),
    scoreKind: record.config.score,
    score: fold.trainScore ?? null,
    closedTrades: winnerTrial?.metrics?.closedTrades ?? record.stitched.closedTrades,
    inputs: target.inputs,
    runAtMs: record.createdAtMs,
    ...(exchange !== undefined ? { exchange } : {}),
    symbolId: market?.symbolId ?? record.symbol,
    ...(record.dataStartMs !== undefined ? { windowFirstBarMs: record.dataStartMs } : {}),
    ...(record.dataEndMs !== undefined ? { windowLastBarMs: record.dataEndMs } : {}),
    ...(record.barCount !== undefined ? { barCount: record.barCount } : {}),
    ...(netProfitPct !== undefined ? { netProfitPct } : {}),
    ...(maxDrawdownPct !== undefined ? { maxDrawdownPct } : {}),
    ...(validation === 'walk-forward' && record.stitched.stern !== undefined
      ? { oosScore: record.stitched.stern }
      : {}),
  }
}

/**
 * A named-set payload from one of a finished record's top
 * candidates: the candidate's full input record (the run's base
 * inputs merged with the candidate's varied values) under the
 * run's origin label.
 */
export function namedSetRequestFromTrial(
  record: WfoRunRecord,
  trial: WfoPersistedTrial,
  name: string,
): SaveNamedParamSetRequest | undefined {
  if (record.baseInputs === undefined) {
    return undefined
  }
  return {
    scriptKey: record.scriptSourceHash,
    scriptTitle: record.strategyTitle,
    name,
    symbol: record.symbol,
    timeframe: appTimeframeForPine(record.timeframe),
    scoreKind: record.config.score,
    score: trial.score ?? null,
    closedTrades: trial.metrics?.closedTrades ?? null,
    inputs: reconstructTrialInputs(record.baseInputs, trial),
    runAtMs: record.createdAtMs,
  }
}

export function appliedFromRun(view: ParamSetRunView): AppliedParamSet {
  return {
    entryId: view.id,
    kind: 'run',
    name: undefined,
    scriptKey: view.scriptKey,
    symbol: view.symbol,
    timeframe: view.timeframe,
    scoreKind: view.scoreKind,
    score: view.score,
    runAtMs: view.runAtMs,
    inputs: view.inputs,
  }
}

/**
 * The applied-set stand of a Community Best champion: the same
 * shape the account's own sets produce, with the community origin
 * and the extra label facts (trade count, data window end) the
 * champion's label states. The entry id is the champion's key —
 * no account entry exists to point at.
 */
export function appliedFromCommunityBest(view: CommunityBestView): AppliedParamSet {
  return {
    entryId: `community:${view.scriptKey}:${view.exchange}:${view.symbolId}:${view.timeframe}`,
    kind: 'community',
    name: undefined,
    scriptKey: view.scriptKey,
    symbol: view.symbolId,
    timeframe: view.timeframe,
    scoreKind: view.scoreKind,
    score: view.score,
    closedTrades: view.closedTrades,
    windowLastBarMs: view.windowLastBarMs,
    runAtMs: view.runAtMs,
    inputs: view.inputs,
  }
}

export function appliedFromSet(view: ParamSetView): AppliedParamSet {
  return {
    entryId: view.id,
    kind: 'named',
    name: view.name,
    scriptKey: view.scriptKey,
    symbol: view.symbol,
    timeframe: view.timeframe,
    scoreKind: view.scoreKind,
    score: view.score,
    runAtMs: view.runAtMs,
    inputs: view.inputs,
  }
}

/**
 * The values an apply writes into the settings: the set's value
 * for every input the script still declares. An id the script no
 * longer declares is skipped (nothing on screen could hold it),
 * and an input the set does not carry keeps its current value —
 * a set from an older script version must not blank newer inputs.
 */
export function paramSetApplyValues(
  inputs: readonly PineInputView[],
  setInputs: Readonly<Record<string, PineInputValue>>,
): Record<string, PineInputValue> {
  const values: Record<string, PineInputValue> = {}
  for (const input of inputs) {
    const value = setInputs[input.id]
    if (value !== undefined) {
      values[input.id] = value
    }
  }
  return values
}

/**
 * The declared inputs whose live value differs from the applied
 * set — the modified hint's whole judgement. Only ids the set
 * carries and the script still declares can deviate; anything
 * else is not a change to the set's stand.
 */
export function paramSetDeviations(
  setInputs: Readonly<Record<string, PineInputValue>>,
  currentValues: Readonly<Record<string, PineInputValue>>,
  inputs: readonly PineInputView[],
): readonly string[] {
  const deviations: string[] = []
  for (const input of inputs) {
    const setValue = setInputs[input.id]
    if (setValue === undefined) {
      continue
    }
    const current = currentValues[input.id] ?? input.currentValue
    if (current !== setValue) {
      deviations.push(input.id)
    }
  }
  return deviations
}
