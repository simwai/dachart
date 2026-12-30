export interface WfoSpaceAudit {
  readonly combinations: number
  readonly totalEvaluations: number
  readonly errors: readonly string[]
  readonly warnings: readonly string[]
}
