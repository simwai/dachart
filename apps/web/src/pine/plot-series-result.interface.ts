import { type AxisChipDatum } from './axis-chip-datum.interface.js'
import { type GraphicsItem } from './graphics-item.type.js'

/** What one setSeries pass produced, beyond the series themselves. */
export interface PlotSeriesResult {
  /** Per-bar colour overrides from `barcolor` series, keyed by bar time in epoch seconds. */
  readonly barColors: ReadonlyMap<number, string>
  /**
   * Marker texts as tag items for the graphics primitive. The chart
   * library's own marker text cannot be sized per script and carries
   * no box, so texts ride the primitive at the Pine size and colours
   * the script declared; the library keeps only the glyphs.
   */
  readonly markerLabels: readonly GraphicsItem[]
  /** The price scale ids the created series attach to. */
  readonly scaleIds: ReadonlySet<string>
  /**
   * Last values for the pane's custom axis chips, one per chip-
   * earning plot, in view order. Only a manager in customAxisChips
   * mode collects them; the native chips are off for its series, so
   * these data are the pane's only last-value labels.
   */
  readonly axisChips: readonly AxisChipDatum[]
}
