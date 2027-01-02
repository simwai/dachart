/**
 * The stacked (non-overlay) indicator panes of one chart pane.
 * Every study the layout carries gets a seat. The stack used to
 * admit only the first MAX_INDICATOR_PANES entries (TradingView's
 * six-pane cap, enforced here at render time), which silently
 * unseated every study past the sixth in a layout that carried
 * more — a restored or synced layout, or one whose studies were
 * reclassified as panel studies when their runs landed. The
 * unseated study kept its legend row and its place in the layout
 * but its pane never rendered, and deleting a seated study
 * admitted exactly one more (Simon's report, 2027-01-02). The
 * cap now lives only where it is loud: the add paths refuse a
 * NEW panel study past the cap with the cap notice, before the
 * study ever reaches the layout. A study that is in the layout
 * always renders.
 */

import { MAX_INDICATOR_PANES } from '@dachart/shared/layout.js'
import { type SubPaneStack } from './sub-pane-stack.interface'

export { MAX_INDICATOR_PANES }

export function buildSubPaneStack(entryIds: readonly string[]): SubPaneStack {
  return {
    admitted: [...entryIds],
    capHit: false,
  }
}
