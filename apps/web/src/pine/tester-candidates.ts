import { resolveSelectedKey } from "./bottom-panel-sections.js"

/**
 * The strategies the Strategy Tester may show: the ones the eye in
 * their chart legend left visible. Eye-hiding is the only thing
 * that takes a strategy out of the tester. The pick inside the
 * tester is the chart's one active strategy (Simon, 2026-12-31):
 * it never touches candidacy, but the chart's label rendering
 * answers to it — a candidate that is not the pick draws no labels
 * (see active-strategy.ts).
 */
export interface TesterCandidateEntry {
  readonly key: string
  /** The layout instance's eye state; absent means visible. */
  readonly hidden?: boolean | undefined
}

/** The candidate keys, in chart order: every entry the eye left visible. */
export function testerCandidateKeys(entries: readonly TesterCandidateEntry[]): readonly string[] {
  return entries.filter((entry) => entry.hidden !== true).map((entry) => entry.key)
}

/**
 * The strategy the tester shows: the stored pick while it is still
 * a candidate, otherwise the first candidate — so eye-hiding the
 * displayed strategy falls back to another visible one on the next
 * render, with no cleanup pass. Undefined when no strategy is
 * visible at all; the panel renders its empty state then, never a
 * stale run of a hidden strategy.
 */
export function resolveTesterCandidateKey(
  entries: readonly TesterCandidateEntry[],
  pickedKey: string | undefined,
): string | undefined {
  return resolveSelectedKey(testerCandidateKeys(entries), pickedKey)
}

/**
 * True when the chart carries strategies but every one is
 * eye-hidden: the tester section stays on screen with its empty
 * state instead of disappearing as if no strategy existed.
 */
export function allTestersEyeHidden(entries: readonly TesterCandidateEntry[]): boolean {
  return entries.length > 0 && testerCandidateKeys(entries).length === 0
}
