/** The simplified DCF element: separate from the score, never counted into it. */
export interface ModelValueResult {
  /** True when free cash flow per share is not positive: no model value exists. */
  readonly negativeFcf: boolean
  readonly fcfPerShare: number | null
  /** The growth rate the projection actually used, after capping. */
  readonly growthRate: number | null
  readonly valuePerShare: number | null
  /** Model value against the current price as a fraction (0.31 means 31% above). */
  readonly difference: number | null
}
