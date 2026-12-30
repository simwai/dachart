/**
 * One insider transaction as the source reported it. The kind is the
 * adapter's reading of the source's own transaction text: only rows
 * the text plainly calls a purchase or a sale are classified, and
 * everything else (option exercises, grants, rows the source leaves
 * undescribed) stays "other" rather than being guessed into a side.
 */
export interface InsiderTransaction {
  readonly filerName: string
  readonly filerRelation: string | null
  /** ISO calendar date (yyyy-mm-dd) of the transaction. */
  readonly date: string
  readonly kind: "buy" | "sell" | "other"
  readonly shares: number | null
  /** Transaction value in the quote currency, when the source names one. */
  readonly value: number | null
  /** The source's own wording for the transaction, when it carries any. */
  readonly transactionText: string | null
}
