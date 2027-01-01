export interface WfoProgress {
  readonly phase: 'probe' | 'static' | 'fold' | 'stitched'
  readonly foldsCompleted: number
  readonly foldsTotal: number
  readonly candidatesCompleted: number
  readonly candidatesTotal: number
  readonly elapsedMs: number
  readonly probeMs: number | undefined
  readonly estimatedTotalMs: number | undefined
  /** Trials finished in the fold currently being searched, and
   * its best train score so far. A sampled search reports after
   * every trial; a grid fold reports after every batch (its
   * trials land in parallel batches, so the count moves in
   * steps, never per trial). */
  readonly foldTrials: number | undefined
  /** Trials the current fold's search plans to run, beside
   * foldTrials: the enumerated candidate count for a grid, the
   * configured budget for a sampled search (or the space size
   * when the space fit inside the budget and the sampler fell
   * back to enumerating it whole). Undefined outside a fold
   * search — the probe and static phases have no trials. */
  readonly foldTrialsTotal: number | undefined
  readonly bestScore: number | undefined
  /** Closed trades behind the best score, reported beside it so a
   * best of exactly 0 reads as what it is — a best whose runs closed
   * no (or almost no) trades — instead of a suspicious constant. */
  readonly bestClosedTrades: number | undefined
}
