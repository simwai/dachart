export interface PaperEvaluatorConfig {
  /** Fallback heartbeat and delay cap. The schedule itself follows
   * bar closes (see the class comment); this bounds how long an
   * instance with no group-mates can wait for a retry. */
  readonly tickMs: number
  readonly warmupBars: number
  readonly maxRunMs: number
}
