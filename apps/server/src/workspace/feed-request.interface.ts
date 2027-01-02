export type FeedSort = 'new' | 'top' | 'trending'

export interface FeedRequest {
  readonly sort: FeedSort
  readonly symbol: string | undefined
  /** When set, only publications tagged with one of these symbols
   * (the Following feed: the caller's followed symbols). */
  readonly onlySymbols: readonly string[] | undefined
  readonly limit: number
}
