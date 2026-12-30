import { describe, expect, it } from "vitest"

import type { PineInputView } from "../src/shared/pine.js"
import type { WfoDimension } from "../src/shared/wfo.js"
import {
  proposeWfoDraft,
  restoreWfoDraft,
  wfoDraftValues,
} from "../src/web/pine/wfo-draft.js"

function intInput(id: string, title: string, defaultValue: number): PineInputView {
  return { id, title, type: "integer", defaultValue, currentValue: defaultValue }
}

const FAST = intInput("in_fast", "Fast length", 50)
const SLOW = intInput("in_slow", "Slow length", 200)

function storedDimension(inputId: string, values: number[], stepMode?: "linear"): WfoDimension {
  return {
    inputId,
    kind: "int",
    values,
    ...(stepMode !== undefined ? { stepMode } : {}),
  }
}

describe("proposeWfoDraft", () => {
  it("proposes a fibonacci space for length inputs and a linear one otherwise", () => {
    expect(proposeWfoDraft(FAST).stepMode).toBe("fibonacci")
    expect(proposeWfoDraft(intInput("in_qty", "Quantity", 4)).stepMode).toBe("linear")
  })
})

describe("restoreWfoDraft", () => {
  it("restores the step from the stored list instead of resetting it to the proposal", () => {
    // Regression (live, 2026-12-30): a dimension measured at step 10
    // reopened at step 1 because the restore kept only min and max.
    const draft = restoreWfoDraft(FAST, storedDimension("in_fast", [50, 60, 70, 80, 90], "linear"), true)
    expect(draft.included).toBe(true)
    expect(draft.min).toBe(50)
    expect(draft.max).toBe(90)
    expect(draft.step).toBe(10)
    expect(wfoDraftValues(draft)).toEqual([50, 60, 70, 80, 90])
  })

  it("restores the stored list verbatim when it is not an arithmetic range", () => {
    // linearValues inserts an in-range default into the list, so a
    // stored list can carry a gap no single step reproduces; the
    // reopened draft must still mean the measured candidates.
    const draft = restoreWfoDraft(FAST, storedDimension("in_fast", [2, 4, 6, 9, 10], "linear"), true)
    expect(wfoDraftValues(draft)).toEqual([2, 4, 6, 9, 10])
  })

  it("drops the verbatim list once the user edits the range", () => {
    const draft = restoreWfoDraft(FAST, storedDimension("in_fast", [2, 4, 6, 9, 10], "linear"), true)
    draft.step = 3
    expect(wfoDraftValues(draft)).toEqual([2, 5, 8])
  })

  it("reopens a dimension the stored config left out as left out", () => {
    // Regression (live, 2026-12-30): "Slow length" was unchecked for
    // the stored run and came back checked on reopen.
    const draft = restoreWfoDraft(SLOW, undefined, true)
    expect(draft.included).toBe(false)
  })

  it("starts every dimension included when no config was ever stored", () => {
    expect(restoreWfoDraft(SLOW, undefined, false).included).toBe(true)
  })
})
