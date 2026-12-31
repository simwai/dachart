/** One institutional holder row from the source's quarterly filings. */
export interface InstitutionalHolder {
  readonly organization: string
  /** ISO calendar date (yyyy-mm-dd) of the filing this row comes from. */
  readonly reportDate: string
  readonly shares: number | null
  /** Stake as a fraction (0.0796 means 7.96% of shares outstanding). */
  readonly pctHeld: number | null
  /**
   * Change in the holder's position against its previous filing, as
   * a fraction (0.1372 means the position grew 13.72%), as the
   * source reports it; null when it reports none.
   */
  readonly pctChange: number | null
}
