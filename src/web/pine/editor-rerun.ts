/**
 * The Pine editor's automatic re-run decision.
 *
 * The editor re-runs its script when the series of the pane it
 * targets changes -- a new symbol, source or timeframe on that
 * pane -- so the run it shows belongs to the candles on screen. A
 * change of the targeted pane itself is not a series change: the
 * user only switched panes, and the pane they land on already
 * carries and renders its own studies.
 *
 * The distinction matters because an editor run applies as a new
 * study instance on the targeted pane. When a pane switch was
 * treated as a series change, every switch back and forth stacked
 * another copy of the editor's script onto each pane.
 */

export interface EditorTargetSnapshot {
  readonly paneIndex: number
  /** The targeted pane's series identity: data source, symbol, timeframe. */
  readonly seriesKey: string
}

export function editorTargetSnapshot(
  paneIndex: number,
  pane: { readonly source: string; readonly symbolId: string; readonly timeframe: string },
): EditorTargetSnapshot {
  return { paneIndex, seriesKey: `${pane.source}|${pane.symbolId}|${pane.timeframe}` }
}

/**
 * Whether moving from the previous target snapshot to the next one
 * is a series change worth an automatic re-run: same pane, different
 * series. A different pane index is a switch and never re-runs, and
 * the first snapshot has nothing to compare against.
 */
export function shouldRerunForTargetChange(
  previous: EditorTargetSnapshot | undefined,
  next: EditorTargetSnapshot | undefined,
): boolean {
  if (previous === undefined || next === undefined) {
    return false
  }
  return previous.paneIndex === next.paneIndex && previous.seriesKey !== next.seriesKey
}
