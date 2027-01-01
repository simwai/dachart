/**
 * The custom range's uncommitted state. The dates are a draft until
 * they resolve: an invalid pair shows its message and the applied
 * window stays where it was, so the numbers on screen always belong
 * to the labelled range. The transitions are pure so the draft's
 * rules are testable without the tester component; the component
 * owns the ref and the apply effect.
 */
export interface TesterRangeDraft {
  readonly open: boolean
  readonly from: string
  readonly to: string
}
