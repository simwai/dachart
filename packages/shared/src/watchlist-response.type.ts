import { type ListResponse } from './list-response.interface.js'
import { type WatchlistItemView } from './watchlist-item-view.interface.js'

export type WatchlistResponse = ListResponse<WatchlistItemView>
