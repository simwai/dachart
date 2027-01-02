/**
 * Custom last-value chips for a sub-pane's right price axis. The
 * chart library's native chips centre one per series on its last
 * value and do no collision handling between them, so a study whose
 * plots end near each other (a MACD family: line, signal, histogram,
 * zero line) painted five chips over one another and over the axis
 * ticks. These chips are drawn by a series primitive into the axis
 * strip instead — same values, same series colours — and their
 * vertical placement goes through the tag de-collision rule, so
 * clustered last values fan out into readable, non-overlapping
 * chips. The native chips are switched off for the pane's series
 * (PlotSeriesManager's customAxisChips mode); the main pane keeps
 * the native ones.
 */

export interface AxisChipDatum {
  readonly value: number
  readonly color: string
}
