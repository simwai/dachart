import type { PineInputView } from "../../shared/pine.js"
import {
  fibonacciValues,
  isLengthInput,
  linearValues,
  type WfoDimension,
} from "../../shared/wfo.js"

/**
 * The range fields a stored dimension was restored from, with the
 * stored value list itself. A stored config carries exact candidate
 * lists, never ranges, so a restore that only kept min and max would
 * silently re-measure a different space on the next run (a linear
 * step of 10 reopened as step 1, an inserted default value dropped).
 * While the draft's fields still equal this snapshot, the stored
 * list is the draft's list, verbatim; editing any field drops back
 * to generating from the range.
 */
export interface WfoRestoredRange {
  readonly min: number
  readonly max: number
  readonly stepMode: "linear" | "fibonacci"
  readonly step: number
  readonly values: readonly number[]
}

export interface WfoDimDraft {
  readonly input: PineInputView
  included: boolean
  min: number
  max: number
  stepMode: "linear" | "fibonacci"
  step: number
  restored: WfoRestoredRange | undefined
}

export function numericInputDefault(input: PineInputView): number {
  return typeof input.defaultValue === "number" ? input.defaultValue : 0
}

export function proposeWfoDraft(input: PineInputView): WfoDimDraft {
  const fallback = numericInputDefault(input)
  const min = input.minval ?? (fallback >= 2 ? Math.floor(fallback * 0.5) : fallback * 0.5)
  const max = input.maxval ?? fallback * 2
  const length = isLengthInput(input.id, input.title)
  return {
    input,
    included: true,
    min,
    max,
    stepMode: input.type === "integer" && length ? "fibonacci" : "linear",
    step: input.step ?? (input.type === "integer" ? 1 : (max - min) / 10 || 1),
    restored: undefined,
  }
}

/**
 * The draft for one input, seeded from the stored run's config when
 * there is one. A dimension the stored config names reopens with its
 * exact list (see WfoRestoredRange) and its step derived from the
 * list's first gap; a dimension it does not name was left out of
 * that space, so it reopens left out instead of silently rejoining.
 */
export function restoreWfoDraft(
  input: PineInputView,
  stored: WfoDimension | undefined,
  hasStoredConfig: boolean,
): WfoDimDraft {
  const draft = proposeWfoDraft(input)
  if (stored === undefined) {
    draft.included = !hasStoredConfig
    return draft
  }
  const values = stored.values
    .filter((value): value is number => typeof value === "number")
    .sort((a, b) => a - b)
  if (values.length === 0) {
    return draft
  }
  draft.min = values[0] as number
  draft.max = values[values.length - 1] as number
  draft.stepMode = stored.stepMode ?? draft.stepMode
  if (draft.stepMode === "linear" && values.length >= 2) {
    const gap = (values[1] as number) - (values[0] as number)
    draft.step = Math.round(gap * 1e10) / 1e10
  }
  draft.restored = {
    min: draft.min,
    max: draft.max,
    stepMode: draft.stepMode,
    step: draft.step,
    values,
  }
  return draft
}

export function wfoDraftValues(draft: WfoDimDraft): number[] {
  const restored = draft.restored
  if (
    restored !== undefined &&
    draft.min === restored.min &&
    draft.max === restored.max &&
    draft.stepMode === restored.stepMode &&
    draft.step === restored.step
  ) {
    return [...restored.values]
  }
  const fallback = numericInputDefault(draft.input)
  if (draft.stepMode === "fibonacci") {
    return fibonacciValues(draft.min, draft.max, fallback)
  }
  return linearValues(draft.min, draft.max, draft.step, fallback, draft.input.type === "integer")
    .values
}
