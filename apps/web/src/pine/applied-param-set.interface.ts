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
  readonly kind: 'run' | 'named' | 'community'
  /** The user-chosen name for a named set; undefined for a
   * history entry, whose label is its origin. */
  readonly name: string | undefined
  readonly scriptKey: string
  readonly symbol: string
  readonly timeframe: string
  readonly scoreKind: 'stern' | 'calmar'
  readonly score: number | null
  /** The winner's closed-trade count; carried by a Community Best
   * stand, whose label states it. Undefined for the account's own
   * sets, whose labels never showed it. */
  readonly closedTrades?: number | null
  /** The last bar of the data window the score was computed over;
   * carried by a Community Best stand, whose label states it as
   * "data until …". */
  readonly windowLastBarMs?: number
  readonly runAtMs: number
  readonly inputs: ParamSetInputs
}
