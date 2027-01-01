export interface EditorTargetSnapshot {
  readonly paneIndex: number
  /** The targeted pane's series identity: data source, symbol, timeframe. */
  readonly seriesKey: string
}
