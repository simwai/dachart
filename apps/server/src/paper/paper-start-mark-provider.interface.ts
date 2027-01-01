/**
 * The latest closed bar for a market at start time. Spec §4.3 fixes
 * the booking floor at start, not at the first evaluation that
 * happens to run afterwards: the watermark is initialised to the
 * latest closed bar when the instance starts, so a bar closing in
 * the gap before the first tick is pre-start history, never a fill.
 */
export interface PaperStartMarkProvider {
  latestClosedBarMs(target: {
    readonly symbolId: string
    readonly timeframe: string
    readonly source: string
  }): Promise<number | null>
}
