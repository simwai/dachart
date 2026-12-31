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
   * its best train score so far. Sampled searches fill these in;
   * a grid fold reports neither (its trials land all at once). */
  readonly foldTrials: number | undefined
  readonly bestScore: number | undefined
  /** Closed trades behind the best score, reported beside it so a
   * best of exactly 0 reads as what it is — a best whose runs closed
   * no (or almost no) trades — instead of a suspicious constant. */
  readonly bestClosedTrades: number | undefined
}
