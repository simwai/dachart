import { type PineCandle } from "@dachart/shared/pine-candle.js"
import { type PineDrawingView } from "@dachart/shared/pine-drawing-view.js"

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
}
