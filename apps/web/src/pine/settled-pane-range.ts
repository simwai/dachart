import { type VisibleTimeRange } from './visible-time-range.interface.js'

/**
 * The window a sub-pane last settled on — always one the parent's
 * sync applied (a pan of the pane itself reaches it that way too:
 * the parent hands the adopted window back to every pane). A data
 * apply restores it instead of scrolling to the pane's own
 * real-time edge:
 * the unconditional scroll yanked the pane away from the stack's
 * window on every study re-run and emitted a range change outside
 * the parent's echo guard, which the parent then pushed into the
 * main chart as if it were user input — the two charts fought.
 * Before anything has settled (the first applies), there is no
 * window to restore: the caller leaves the chart's default window
 * alone and the parent hands the fresh pane the stack's window,
 * which settles it.
 */
export class SettledPaneRange {
  private _range: VisibleTimeRange | null = null

  settle(range: VisibleTimeRange | null): void {
    if (range) {
      this._range = range
    }
  }

  settled(): VisibleTimeRange | null {
    return this._range
  }
}
