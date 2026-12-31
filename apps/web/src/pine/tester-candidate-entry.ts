/**
 * The strategies the Strategy Tester may show: the ones the eye in
 * their chart legend left visible. Eye-hiding is the only thing
 * that takes a strategy out of the tester — the pick inside the
 * tester never hides anything anywhere (it did until 2026-12-30,
 * when Simon replaced the tester-driven blending with the legend
 * eye as the single visibility control).
 */
export interface TesterCandidateEntry {
  readonly key: string
  /** The layout instance's eye state; absent means visible. */
  readonly hidden?: boolean | undefined
}
