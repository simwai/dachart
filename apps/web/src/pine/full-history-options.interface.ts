import { type Candle } from '@dachart/shared/candle.interface.js'

export interface FullHistoryOptions {
  /** Bars per endpoint page (the endpoint's own limit). */
  readonly pageSize: number
  /** Bar duration of the pane's timeframe. */
  readonly stepMs: number
  /** Oldest bar time the walk must reach; undefined = everything
   * the source holds (up to the cap). */
  readonly targetStartMs: number | undefined
  /** The series cap (the chart backfill's MAX_SERIES_BARS). */
  readonly maxBars: number
  /** Bars a previous walk already loaded for this series, newest
   * page included. The walk resumes paging below the seed's oldest
   * bar instead of refetching pages a caller already holds; the
   * seed's head is the caller's snapshot, exactly as a cache hit
   * would serve it. Absent = a fresh walk from the newest page. */
  readonly seedCandles?: readonly Candle[] | undefined
  /** Pages fetched in parallel per batch. A batch page is merged
   * only at the anchor the sequential walk would have used, and
   * only while the pages before it landed exactly on their
   * predicted bars; the first page that misses its prediction ends
   * batching for the rest of the walk. Defaults to 4. */
  readonly batchSize?: number | undefined
}
