import {
  resolveTesterWindow,
  toDateInputValue,
  type TesterRangeResolution,
  type TesterRangeSelection,
} from "@dachart/shared/tester-range.js"
import { type TesterDataBounds } from "@dachart/shared/tester-data-bounds.js"
import { type TesterRangeMessages } from "@dachart/shared/tester-range-messages.js"

/**
 * The custom range's uncommitted state. The dates are a draft until
 * they resolve: an invalid pair shows its message and the applied
 * window stays where it was, so the numbers on screen always belong
 * to the labelled range. The transitions are pure so the draft's
 * rules are testable without the tester component; the component
 * owns the ref and the apply effect.
 */
export interface TesterRangeDraft {
  readonly open: boolean
  readonly from: string
  readonly to: string
}

export const EMPTY_TESTER_RANGE_DRAFT: TesterRangeDraft = { open: false, from: "", to: "" }

/** A persisted custom selection reopens the draft with its dates. */
export function syncTesterRangeDraft(
  draft: TesterRangeDraft,
  selection: TesterRangeSelection,
): TesterRangeDraft {
  if (selection.preset !== "custom") {
    return draft
  }
  return { open: true, from: selection.from ?? draft.from, to: selection.to ?? draft.to }
}

/** Choosing Custom opens the draft, seeding empty dates from the data bounds. */
export function openTesterRangeDraft(
  draft: TesterRangeDraft,
  bounds: TesterDataBounds | undefined,
): TesterRangeDraft {
  return {
    open: true,
    from: draft.from === "" && bounds !== undefined ? toDateInputValue(bounds.startMs) : draft.from,
    to: draft.to === "" && bounds !== undefined ? toDateInputValue(bounds.endMs) : draft.to,
  }
}

export function closeTesterRangeDraft(draft: TesterRangeDraft): TesterRangeDraft {
  return draft.open ? { ...draft, open: false } : draft
}

export function testerRangeDraftSelection(draft: TesterRangeDraft): TesterRangeSelection {
  return { preset: "custom", from: draft.from, to: draft.to }
}

export function resolveTesterRangeDraft(
  draft: TesterRangeDraft,
  bounds: TesterDataBounds | undefined,
  messages: TesterRangeMessages,
): TesterRangeResolution {
  return resolveTesterWindow(testerRangeDraftSelection(draft), bounds, messages)
}

/** The message to show for the draft, or undefined while it is closed or valid. */
export function testerRangeDraftError(
  draft: TesterRangeDraft,
  resolution: TesterRangeResolution,
): string | undefined {
  return draft.open && resolution.status === "invalid" ? resolution.message : undefined
}

/** The selection a commit applies, or undefined while the draft is invalid. */
export function testerRangeDraftCommit(
  draft: TesterRangeDraft,
  resolution: TesterRangeResolution,
): TesterRangeSelection | undefined {
  return resolution.status === "ok" ? testerRangeDraftSelection(draft) : undefined
}
