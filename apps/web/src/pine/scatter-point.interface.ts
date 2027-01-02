/** One point of the parameter scatter: its axis value, its score,
 * and whether it belongs to the highlighted top set. */
export interface ScatterPoint {
  readonly x: number
  readonly score: number
  readonly top: boolean
}
