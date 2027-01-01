import { describe, expect, it } from 'vitest'

import { type PineInputView } from '../packages/shared/src/pine-input-view.interface.js'
import {
  auditSpace,
  WFO_HARD_EVALUATION_LIMIT,
  type WfoDimension,
} from '../packages/shared/src/wfo.js'
import {
  fitDraftsToBudget,
  proposeWfoDraft,
  restoreWfoDraft,
  wfoDimensionsFromDrafts,
  wfoDraftValues,
} from '../apps/web/src/pine/wfo-draft.js'
import { type WfoDimDraft } from '../apps/web/src/pine/wfo-dim-draft.interface.js'

function intInput(
  id: string,
  title: string,
  defaultValue: number,
  extra: Partial<PineInputView> = {},
): PineInputView {
  return { id, title, type: 'integer', defaultValue, currentValue: defaultValue, ...extra }
}

function floatInput(
  id: string,
  title: string,
  defaultValue: number,
  extra: Partial<PineInputView> = {},
): PineInputView {
  return { id, title, type: 'float', defaultValue, currentValue: defaultValue, ...extra }
}

const FAST = intInput('in_fast', 'Fast length', 50)
const SLOW = intInput('in_slow', 'Slow length', 200)

function storedDimension(inputId: string, values: number[], stepMode?: 'linear'): WfoDimension {
  return {
    inputId,
    kind: 'int',
    values,
    ...(stepMode !== undefined ? { stepMode } : {}),
  }
}

describe('proposeWfoDraft', () => {
  it('proposes a fibonacci space for length inputs and a linear one otherwise', () => {
    expect(proposeWfoDraft(FAST).stepMode).toBe('fibonacci')
    expect(proposeWfoDraft(intInput('in_qty', 'Quantity', 4)).stepMode).toBe('linear')
  })

  it('never proposes an inverted range for a negative default', () => {
    // max = default * 2 falls below min = default * 0.5 when the
    // default is negative; the un-swapped proposal generated no
    // values at all.
    const draft = proposeWfoDraft(floatInput('in_bias', 'Bias', -5))
    expect(draft.min).toBeLessThanOrEqual(draft.max)
    const values = wfoDraftValues(draft)
    expect(values.length).toBeGreaterThan(0)
    expect(values).toContain(-5)
  })
})

describe('wfoDimensionsFromDrafts', () => {
  it('drops a draft whose range generates no values instead of running it empty', () => {
    const empty: WfoDimDraft = {
      input: floatInput('in_x', 'Edited away', 3),
      included: true,
      min: 10,
      max: 5,
      stepMode: 'linear',
      step: 1,
      restored: undefined,
    }
    const { dimensions, dropped } = wfoDimensionsFromDrafts([empty, proposeWfoDraft(FAST)])
    expect(dropped).toEqual([empty])
    expect(dimensions.map((dimension) => dimension.inputId)).toEqual(['in_fast'])
    expect(dimensions.every((dimension) => dimension.values.length > 0)).toBe(true)
  })

  it('ignores drafts the user left out of the space', () => {
    const draft = proposeWfoDraft(FAST)
    draft.included = false
    expect(wfoDimensionsFromDrafts([draft])).toEqual({ dimensions: [], dropped: [] })
  })
})

describe('fitDraftsToBudget', () => {
  // The LTB Pivot strategy's shape as the engine projects it: three
  // float dimensions of 12 / 51 / 12 values. At the staging window's
  // 75 folds the raw proposal audited at exactly 550,876 evaluations
  // against the 25,000 hard limit (live finding, 2026-12-30).
  function pivotDrafts(): WfoDimDraft[] {
    return [
      proposeWfoDraft(floatInput('in_prd', 'Pivot Point Period', 2, { minval: 1, maxval: 50 })),
      proposeWfoDraft(floatInput('in_factor', 'ATR Factor', 3, { minval: 1, step: 0.1 })),
      proposeWfoDraft(floatInput('in_pd', 'ATR Period', 10, { minval: 1 })),
    ]
  }

  it('shrinks an over-budget proposal until its audit passes', () => {
    const drafts = pivotDrafts()
    const before = auditSpace(wfoDimensionsFromDrafts(drafts).dimensions, 75)
    expect(before.totalEvaluations).toBe(550_876)
    const adjustments = fitDraftsToBudget(drafts, 75)
    const after = auditSpace(wfoDimensionsFromDrafts(drafts).dimensions, 75)
    expect(after.errors).toEqual([])
    expect(after.totalEvaluations).toBeLessThanOrEqual(WFO_HARD_EVALUATION_LIMIT)
    expect(after.combinations).toBe(245)
    expect(adjustments).toEqual([
      { inputId: 'in_prd', title: 'Pivot Point Period', fromValues: 12, toValues: 7 },
      { inputId: 'in_factor', title: 'ATR Factor', fromValues: 51, toValues: 5 },
      { inputId: 'in_pd', title: 'ATR Period', fromValues: 12, toValues: 7 },
    ])
  })

  it('shrinks deterministically: the same proposal fits to the same space', () => {
    const first = pivotDrafts()
    const second = pivotDrafts()
    fitDraftsToBudget(first, 75)
    fitDraftsToBudget(second, 75)
    expect(first.map((draft) => wfoDraftValues(draft))).toEqual(
      second.map((draft) => wfoDraftValues(draft)),
    )
  })

  it('leaves a space that already fits untouched', () => {
    const drafts = [
      proposeWfoDraft(intInput('in_fast', 'Fast length', 9, { minval: 2, maxval: 100 })),
      proposeWfoDraft(intInput('in_slow', 'Slow length', 21, { minval: 2, maxval: 200 })),
    ]
    const valuesBefore = drafts.map((draft) => wfoDraftValues(draft))
    expect(fitDraftsToBudget(drafts, 10)).toEqual([])
    expect(drafts.map((draft) => wfoDraftValues(draft))).toEqual(valuesBefore)
  })

  it('also coarsens a single dimension over the per-dimension value cap', () => {
    const drafts = [
      proposeWfoDraft(
        floatInput('in_fib', 'Fib Factor', 0.33, { minval: 0, maxval: 1, step: 0.01 }),
      ),
    ]
    expect(wfoDraftValues(drafts[0] as WfoDimDraft).length).toBeGreaterThan(64)
    fitDraftsToBudget(drafts, 2)
    const after = auditSpace(wfoDimensionsFromDrafts(drafts).dimensions, 2)
    expect(after.errors).toEqual([])
  })
})

describe('restoreWfoDraft', () => {
  it('restores the step from the stored list instead of resetting it to the proposal', () => {
    // Regression (live, 2026-12-30): a dimension measured at step 10
    // reopened at step 1 because the restore kept only min and max.
    const draft = restoreWfoDraft(
      FAST,
      storedDimension('in_fast', [50, 60, 70, 80, 90], 'linear'),
      true,
    )
    expect(draft.included).toBe(true)
    expect(draft.min).toBe(50)
    expect(draft.max).toBe(90)
    expect(draft.step).toBe(10)
    expect(wfoDraftValues(draft)).toEqual([50, 60, 70, 80, 90])
  })

  it('restores the stored list verbatim when it is not an arithmetic range', () => {
    // linearValues inserts an in-range default into the list, so a
    // stored list can carry a gap no single step reproduces; the
    // reopened draft must still mean the measured candidates.
    const draft = restoreWfoDraft(
      FAST,
      storedDimension('in_fast', [2, 4, 6, 9, 10], 'linear'),
      true,
    )
    expect(wfoDraftValues(draft)).toEqual([2, 4, 6, 9, 10])
  })

  it('drops the verbatim list once the user edits the range', () => {
    const draft = restoreWfoDraft(
      FAST,
      storedDimension('in_fast', [2, 4, 6, 9, 10], 'linear'),
      true,
    )
    draft.step = 3
    expect(wfoDraftValues(draft)).toEqual([2, 5, 8])
  })

  it('reopens a dimension the stored config left out as left out', () => {
    // Regression (live, 2026-12-30): "Slow length" was unchecked for
    // the stored run and came back checked on reopen.
    const draft = restoreWfoDraft(SLOW, undefined, true)
    expect(draft.included).toBe(false)
  })

  it('starts every dimension included when no config was ever stored', () => {
    expect(restoreWfoDraft(SLOW, undefined, false).included).toBe(true)
  })
})
