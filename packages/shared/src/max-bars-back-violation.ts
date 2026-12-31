export interface MaxBarsBackViolation {
  readonly series: string
  readonly offset: number
  readonly buffer: number
  /** 1-based source line of the offending read. */
  readonly line: number
}
