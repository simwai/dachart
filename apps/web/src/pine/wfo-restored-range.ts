/**
 * The range fields a stored dimension was restored from, with the
 * stored value list itself. A stored config carries exact candidate
 * lists, never ranges, so a restore that only kept min and max would
 * silently re-measure a different space on the next run (a linear
 * step of 10 reopened as step 1, an inserted default value dropped).
 * While the draft's fields still equal this snapshot, the stored
 * list is the draft's list, verbatim; editing any field drops back
 * to generating from the range.
 */
export interface WfoRestoredRange {
  readonly min: number
  readonly max: number
  readonly stepMode: "linear" | "fibonacci"
  readonly step: number
  readonly values: readonly number[]
}
