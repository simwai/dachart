export interface TesterCoverage {
  /** First and last bar the run actually measured over. */
  readonly fromMs: number
  readonly toMs: number
  readonly barCount: number
  /** The window's requested start, when the selection names one. */
  readonly requestedFromMs: number | undefined
  /** The source holds no bars at or before the requested start:
   * the run covers less than was asked, and the header says so. */
  readonly shortfall: boolean
}
