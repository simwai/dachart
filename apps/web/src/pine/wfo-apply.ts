import { type PineInputValue } from '@dachart/shared/pine.js'
import { type PineInputView } from '@dachart/shared/pine-input-view.js'
import { resolveWfoAxes } from '@dachart/shared/wfo-axes-helpers.js'
import { type WfoValidation } from '@dachart/shared/wfo.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.js'
import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.js'

/**
 * What an optimisation hands to the chart when it ends: the full
 * input record to write into the script instance's settings. The
 * panel emits it; the chart view owns the layout entry and the
 * re-run, exactly as it owns every other instance write-back.
 */
export interface WfoApplyRequest {
  readonly inputs: Readonly<Record<string, PineInputValue>>
  readonly validation: WfoValidation
  readonly trigger: 'finished' | 'cancelled'
  /** The fold the applied set won, for a walk-forward apply. */
  readonly foldIndex?: number
}

/**
 * The configuration a finished record applies, by Simon's rule
 * (2026-12-31): a single-window search applies its best set; a
 * walk-forward run applies the FINAL fold's winner — the current
 * regime's configuration, not an average over history. A final
 * fold that produced no winner (no scoreable candidate, a train
 * window too short) applies nothing: an earlier fold's winner is
 * a different regime's answer and is never substituted silently.
 */
export function applyTargetForRecord(
  record: WfoRunRecord,
): { inputs: Readonly<Record<string, PineInputValue>>; foldIndex?: number } | undefined {
  const axes = resolveWfoAxes(record.config)
  if (axes.validation === 'single-window') {
    const winner = record.folds[0]?.winnerInputs
    return winner === null || winner === undefined ? undefined : { inputs: winner }
  }
  const finalFold = record.folds[record.folds.length - 1]
  if (finalFold === undefined || finalFold.winnerInputs === null) {
    return undefined
  }
  return { inputs: finalFold.winnerInputs, foldIndex: finalFold.index }
}

/**
 * The better of two scored candidates under the run's total order
 * as the panel tracks it live: a strictly higher score wins, an
 * unscored candidate never does. This is the best-so-far an
 * apply-on-cancel reads; it deliberately does not re-run the
 * selection's gate — a cancelled search applies the best set it
 * actually found, which is the promise the cancel path makes.
 */
export function betterScoredCandidate(
  current: WfoScoredCandidate | undefined,
  entry: WfoScoredCandidate,
): WfoScoredCandidate | undefined {
  if (entry.score === undefined) {
    return current
  }
  if (current === undefined || current.score === undefined || entry.score > current.score) {
    return entry
  }
  return current
}

/** The declared defaults of an input catalogue, as a full record:
 * what the settings sheet's reset writes back. */
export function defaultInputsRecord(
  inputs: readonly PineInputView[],
): Record<string, PineInputValue> {
  const record: Record<string, PineInputValue> = {}
  for (const input of inputs) {
    record[input.id] = input.defaultValue
  }
  return record
}

/**
 * Whether the instance's current values differ from the script's
 * declared defaults — the condition under which the panel must
 * warn, before a run starts, that applying its result overwrites
 * custom values. Source inputs are exempt: the engine has no host
 * override for them, so their current value is the scripted one by
 * construction and can never be a customisation at risk.
 */
export function hasCustomInputValues(inputs: readonly PineInputView[]): boolean {
  return inputs.some(
    (input) => input.type !== 'source' && input.currentValue !== input.defaultValue,
  )
}

/**
 * The same judgement from the instance's stored overrides — the
 * authoritative record of what the instance actually runs with.
 * A result's input views cannot answer this on their own: the
 * engine reports a view's current value as the declared default
 * even when the run executed with an override (verified against
 * the runner, 2026-12-31), so a view-only check would never see
 * a customisation. An override counts as custom when it differs
 * from its input's declared default; an override equal to the
 * default is a stored no-op, and an id the script no longer
 * declares is not a value at risk.
 */
export function hasCustomOverrides(
  inputs: readonly PineInputView[],
  overrides: Readonly<Record<string, PineInputValue>> | undefined,
): boolean {
  if (overrides === undefined) {
    return false
  }
  return inputs.some(
    (input) =>
      input.type !== 'source' &&
      overrides[input.id] !== undefined &&
      overrides[input.id] !== input.defaultValue,
  )
}
