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
