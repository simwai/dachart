import { type Candle } from '@dachart/shared/candle.interface.js'

export interface FullHistoryResult {
  readonly candles: readonly Candle[]
  /** The source ran out of bars: a page came back short or empty,
   * so the first bar is the listing start, not a loading limit. */
  readonly exhausted: boolean
  /** The walk stopped at the series cap with older bars remaining. */
  readonly hitCap: boolean
}
