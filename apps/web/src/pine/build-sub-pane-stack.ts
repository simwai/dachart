/**
 * The stacked (non-overlay) indicator panes of one chart pane.
 * TradingView caps a chart at 6 stacked indicator panes; the cap is
 * enforced where sub-panes are admitted, so an over-cap study is
 * refused with a notice instead of squeezing the stack.
 */

import { MAX_INDICATOR_PANES } from '@dachart/shared/layout.js'
import { type SubPaneStack } from './sub-pane-stack.interface'

export { MAX_INDICATOR_PANES }

export function buildSubPaneStack(entryIds: readonly string[]): SubPaneStack {
  return {
    admitted: entryIds.slice(0, MAX_INDICATOR_PANES),
    capHit: entryIds.length > MAX_INDICATOR_PANES,
  }
}
