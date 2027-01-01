import { type PineInputValue } from '@dachart/shared/pine.js'
import { type PineInputView } from '@dachart/shared/pine-input-view.interface.js'
import { resolveWfoAxes } from '@dachart/shared/wfo-axes-helpers.js'
import { type WfoValidation } from '@dachart/shared/wfo.js'
import { type WfoRunRecord } from '@dachart/shared/wfo-run-record.interface.js'
import { type WfoScoredCandidate } from '@dachart/shared/wfo-scored-candidate.interface.js'

/**
 * What an optimisation hands to the chart to apply: the full
 * input record to write into the script instance's settings.
 * Applies happen DURING the run, not at its end (Simon's
 * live-apply rule, 2026-12-31): a single-window search applies
 * every new best the moment it is found, and a walk-forward run
 * applies each fold's winner as that fold completes — so the
 * trigger is 'new_best' and a walk-forward apply carries its
 * fold. The panel emits it; the chart view owns the layout
 * entry and the re-run, exactly as it owns every other instance
 * write-back. The settle (finish or cancel) never applies: by
 * then the applied state already is the best-so-far, and the
 * settle only releases the instance claim and posts its note.
 */
export interface WfoApplyRequest {
  readonly inputs: Readonly<Record<string, PineInputValue>>
  readonly validation: WfoValidation
  readonly trigger: 'new_best'
  /** The fold the applied set won, for a walk-forward apply. */
  readonly foldIndex?: number
}

/**
 * The configuration a finished record names as its apply
 * target, by Simon's rule (2026-12-31): a single-window search's
 * best set; a walk-forward run's FINAL fold winner — the current
 * regime's configuration, not an average over history. Under
 * live-apply the fold hook has already written that winner to
 * the settings as the fold completed, so the settle reads this
 * target only to word its note; it never re-applies. A final
 * fold that produced no winner (no scoreable candidate, a train
 * window too short) has no target: the note then names the last
 * fold whose winner was applied live, and that configuration
 * stays — an earlier fold's winner is never substituted
 * silently as the final answer, but live-apply never rolls
 * back either.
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
 * unscored candidate never does. This is the best-so-far the
 * live-apply stream writes to the instance's settings as the
 * search runs; it deliberately does not re-run the selection's
 * gate — what gets applied during the run is the best set the
 * search has actually found so far, which is the promise the
 * live-apply rule makes.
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

/**
 * One step of the live-apply tracking: fold a freshly scored
 * candidate into the running best and say whether it IS a new
 * best. `isNewBest` is the exact moment a single-window search
 * applies — the candidate's set is written to the instance's
 * settings as it is found, not held back for the settle — so it
 * must be true at most once per improvement and never for an
 * unscored or merely equal candidate (an equal score keeps the
 * earlier set, the one already applied).
 */
export function liveBestUpdate(
  current: WfoScoredCandidate | undefined,
  entry: WfoScoredCandidate,
): { best: WfoScoredCandidate | undefined; isNewBest: boolean } {
  const best = betterScoredCandidate(current, entry)
  return { best, isNewBest: best !== current && best !== undefined }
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
