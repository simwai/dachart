/**
 * A book's house rules, held server-side in the book definition —
 * never as controls in the UI, because a rule the user can drift
 * away from the measured geometry without noticing is a rule that
 * stops describing the book (decision B1). A null field disables
 * that one rule for the book; the profile a paper instance starts
 * with is `defaultPaperRiskRules` in the risk engine module.
 */
export interface PaperRiskRules {
  /** Open positions per book, never pooled across books: the cap the
   * measured geometry was taken with. */
  readonly maxConcurrentPositions: number
  /** No pair long and short at once in one book; the first position
   * of a cluster sets its direction until the cluster is flat. */
  readonly antiHedge: boolean
  /** An entry's notional may not exceed the book balance times this
   * multiple. The house standard is 1: no leverage. */
  readonly maxNotionalMultipleOfBalance: number
  /** Consecutive losses on one side that lock that side until a
   * taken opposite-side trade releases it (pooled per side, per
   * book). Null: the book runs no streak lock. */
  readonly streakLockLosses: number | null
  /** Minimum reward-to-risk of an entry's stated target over its
   * stated stop. Applies only to intents that carry levels; an
   * intent without levels passes this rule untouched. */
  readonly minTargetR: number | null
}
