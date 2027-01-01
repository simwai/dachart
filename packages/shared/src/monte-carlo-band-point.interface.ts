/**
 * The spread of simulated equities after a given number of
 * trades: the fan chart's raw material. Percentiles run across
 * the simulated paths at that step, so the band shows where the
 * bulk of orderings stood after that many trades, not a single
 * lucky or unlucky sequence.
 */
export interface MonteCarloBandPoint {
  readonly step: number
  readonly p5: number
  readonly p25: number
  readonly median: number
  readonly p75: number
  readonly p95: number
}
