/**
 * The label text for a range label, supplied by the caller so this
 * shared module stays free of any locale system: the web app injects
 * its translations, the server and tests keep the English default.
 */
export interface TesterRangeLabelText {
  readonly all: string
  /** The already-pluralized "N trade(s)" text for the label's count. */
  readonly tradesLabel: string
  readonly formatMonthYear: (ms: number) => string
}
