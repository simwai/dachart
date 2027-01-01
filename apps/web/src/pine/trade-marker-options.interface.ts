import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { type PineDrawingView } from '@dachart/shared/pine-drawing-view.interface.js'

/** Inputs for one instance's markers, beyond the run itself. */
export interface TradeMarkerOptions {
  /** The bars the run executed on; their extremes anchor the glyphs. */
  readonly candles?: readonly PineCandle[]
  /**
   * The run's own drawings. An entry the script already names with
   * its own label keeps the marker's arrow but not its tag, so the
   * entry carries one name, not two.
   */
  readonly drawings?: readonly PineDrawingView[]
  /**
   * Whether long exits carry their "Close Long (…)" tag. Off when
   * absent: the long-exit tags are the chart's busiest text, so a
   * run shows them only when the instance's layout entry opts in.
   * The exit glyph renders either way, as do the entry tags and the
   * short-exit tags.
   */
  readonly showLongExitLabels?: boolean
}
