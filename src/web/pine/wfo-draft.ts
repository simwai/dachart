import { type PineInputView } from "../../shared/pine-input-view.js"
import {
  auditSpace,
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
  let min = input.minval ?? (fallback >= 2 ? Math.floor(fallback * 0.5) : fallback * 0.5)
  let max = input.maxval ?? fallback * 2
  // The proposal formula inverts for a negative default (max =
  // default * 2 falls below min = default * 0.5), and a script can
  // declare minval above maxval; an inverted range generates no
  // values at all, so swap the ends back into a spanning range.
  if (min > max) {
    const swap = min
    min = max
    max = swap
  }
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

/**
 * The space a set of drafts actually runs, split from the drafts
 * that cannot run: an included draft whose range generates no
 * values (an inverted range after a user edit, a fibonacci window
 * above its sequence) is dropped, never carried as an empty
 * dimension — the run's schema forbids empty value lists, and a
 * silent "Values: " line in the form is how the drop used to hide.
 * The caller names the dropped drafts to the user.
 */
export function wfoDimensionsFromDrafts(drafts: readonly WfoDimDraft[]): {
  dimensions: WfoDimension[]
  dropped: WfoDimDraft[]
} {
  const dimensions: WfoDimension[] = []
  const dropped: WfoDimDraft[] = []
  for (const draft of drafts) {
    if (!draft.included) {
      continue
    }
    const values = wfoDraftValues(draft)
    if (values.length === 0) {
      dropped.push(draft)
      continue
    }
    dimensions.push({
      inputId: draft.input.id,
      kind: draft.input.type === "integer" ? "int" : "float",
      values,
      stepMode: draft.stepMode,
    })
  }
  return { dimensions, dropped }
}

/** One coarsening step on a draft: double a linear step, or fall
 * back from fibonacci stepping to a coarse linear grid. */
export function coarsenWfoDraft(draft: WfoDimDraft): void {
  if (draft.stepMode === "linear") {
    draft.step *= 2
  } else {
    draft.stepMode = "linear"
    draft.step = Math.max(1, Math.round((draft.max - draft.min) / 8))
  }
}

export interface WfoFitAdjustment {
  readonly inputId: string
  readonly title: string
  readonly fromValues: number
  readonly toValues: number
}

/**
 * Shrink a freshly proposed space until its audit passes: while the
 * space is over the hard evaluation limit or a dimension exceeds
 * the per-dimension value cap, coarsen the widest dimension
 * (declaration order breaks ties, so the same script and window
 * always shrink to the same space). A coarsening that does not
 * reduce a dimension's value count retires that dimension from
 * further attempts instead of looping on it. Only proposals are
 * fitted — a stored config's lists are a measured space and reopen
 * verbatim, never re-fitted.
 */
export function fitDraftsToBudget(drafts: WfoDimDraft[], foldCount: number): WfoFitAdjustment[] {
  const included = drafts.filter((draft) => draft.included)
  const startCounts = new Map(
    included.map((draft) => [draft.input.id, wfoDraftValues(draft).length]),
  )
  const exhausted = new Set<string>()
  for (let iteration = 0; iteration < 500; iteration += 1) {
    const { dimensions } = wfoDimensionsFromDrafts(drafts)
    const audit = auditSpace(dimensions, foldCount)
    const needsShrink = audit.errors.some(
      (error) => error.startsWith("over-hard-limit") || error.startsWith("too-many-values"),
    )
    if (!needsShrink) {
      break
    }
    let target: WfoDimDraft | undefined
    let targetCount = 1
    for (const draft of included) {
      if (exhausted.has(draft.input.id)) {
        continue
      }
      const count = wfoDraftValues(draft).length
      if (count > targetCount) {
        target = draft
        targetCount = count
      }
    }
    if (target === undefined) {
      break
    }
    const stepMode = target.stepMode
    const step = target.step
    coarsenWfoDraft(target)
    if (wfoDraftValues(target).length >= targetCount) {
      target.stepMode = stepMode
      target.step = step
      exhausted.add(target.input.id)
    }
  }
  return included.flatMap((draft) => {
    const from = startCounts.get(draft.input.id) ?? 0
    const to = wfoDraftValues(draft).length
    return from > to
      ? [{ inputId: draft.input.id, title: draft.input.title, fromValues: from, toValues: to }]
      : []
  })
}
