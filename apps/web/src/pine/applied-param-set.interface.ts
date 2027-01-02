import { type ParamSetInputs } from '@dachart/shared/param-set-inputs.type.js'

/**
 * The parameter set currently standing on a script instance
 * because the user applied it — from the settings sheet's
 * load-last button or from a history entry in the optimiser.
 * The panel shows its origin label; the stored inputs are the
 * reference the modified hint compares the live values against.
 * Session state only: a reload forgets the association, never
 * the values themselves (they persist in the layout as usual).
 */
export interface AppliedParamSet {
  readonly entryId: string
  readonly kind: 'run' | 'named'
  /** The user-chosen name for a named set; undefined for a
   * history entry, whose label is its origin. */
  readonly name: string | undefined
  readonly scriptKey: string
  readonly symbol: string
  readonly timeframe: string
  readonly scoreKind: 'stern' | 'calmar'
  readonly score: number | null
  readonly runAtMs: number
  readonly inputs: ParamSetInputs
}
