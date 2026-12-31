export interface WfoRng {
  /** Uniform in [0, 1). */
  nextFloat(): number
  /** Uniform integer in [0, bound). */
  nextInt(bound: number): number
  /** Standard normal sample. */
  nextGaussian(): number
}
