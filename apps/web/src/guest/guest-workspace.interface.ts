import { type LayoutView } from '@dachart/shared/layout-view.interface.js'
import { type ScriptView } from '@dachart/shared/script-view.interface.js'
import { type WatchlistItemView } from '@dachart/shared/watchlist-item-view.interface.js'
import { type Drawing } from '@dachart/shared/drawing.js'

export interface GuestWorkspace {
  readonly layouts: readonly LayoutView[]
  readonly drawingsByLayout: Readonly<Record<string, readonly Drawing[]>>
  readonly scripts: readonly ScriptView[]
  readonly watchlist: readonly WatchlistItemView[]
}
