export interface WfoGpModel {
  /** Posterior mean at a point, in the observations' own units. */
  mean(point: readonly number[]): number
  /** Posterior standard deviation at a point, same units. */
  sd(point: readonly number[]): number
}
