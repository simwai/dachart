/** A resolved window in epoch ms; an undefined bound is open. */
export interface TesterRangeWindow {
  readonly startMs: number | undefined
  readonly endMs: number | undefined
  readonly isFull: boolean
}
