/**
 * One symbol the user follows for community purposes. A follow is a
 * watchlist extension, not a social edge: it only steers which new
 * public scripts surface in the user's Following feed.
 */
export interface SymbolFollowView {
  readonly id: string
  readonly symbolId: string
  readonly createdAt: string
}
