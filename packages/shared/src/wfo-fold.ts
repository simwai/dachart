export interface WfoFold {
  readonly index: number
  readonly trainStartMs: number
  /** Fold boundary: train is bars before this, OOS starts here. */
  readonly boundaryMs: number
  /** Exclusive OOS end (the next boundary, or just past the last bar). */
  readonly oosEndExclusiveMs: number
  /** The last OOS bar's open time. */
  readonly oosLastBarMs: number
  readonly trainBarCount: number
  readonly oosBarCount: number
  readonly partial: boolean
}
