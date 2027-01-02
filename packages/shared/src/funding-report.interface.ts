export interface FundingReport {
  /**
   * Net funding received per input trade, aligned by index (positive:
   * the position received funding; negative: it paid). Null where the
   * trade is not covered -- a partial sum would read as exact while
   * silently understating the cost, so uncovered trades report nothing.
   */
  readonly perTrade: ReadonlyArray<number | null>
  /** Sum over all trades; null when any trade is uncovered. */
  readonly total: number | null
}
