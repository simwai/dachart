/**
 * Whether any applied run on a pane starts after the loaded series
 * now starts — the coverage gap a history backfill opens. A study's
 * run is computed over the series as it stands when the run happens;
 * when a later backfill page prepends older bars, the candles extend
 * back but the run does not, so the study's plots stop at its run's
 * first bar while the candles run on. The pane compares every
 * applied run's first bar against the series' first bar and re-runs
 * when this returns true, so plots always span the loaded history
 * from each plot's own warmup to the last bar.
 *
 * A pane with no applied run has no gap to close (the first run,
 * whenever it happens, reads the series as it then stands), and a
 * run whose first bar is the series' first bar already covers it.
 */
export function hasPlotCoverageGap(
  appliedStartMs: ReadonlyArray<number | undefined>,
  seriesStartMs: number | undefined,
): boolean {
  if (seriesStartMs === undefined) {
    return false
  }
  return appliedStartMs.some((startMs) => startMs !== undefined && startMs > seriesStartMs)
}
