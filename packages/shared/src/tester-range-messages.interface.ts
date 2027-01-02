/**
 * Resolve a selection against the run's data span. Presets anchor to
 * the last bar, never to the wall clock, so a range means the same
 * thing on every re-open of the layout. A custom selection without
 * both dates, or with its start after its end, is invalid: callers
 * surface the message and keep the last valid window rather than
 * presenting numbers for a window nobody picked.
 */
/**
 * The invalid-range messages resolveTesterWindow reports. The web
 * layer injects its localized texts; the defaults are the original
 * English wording, so non-web callers see no change.
 */
export interface TesterRangeMessages {
  pickBothDates: string
  unreadableDates: string
  startAfterEnd: string
}
