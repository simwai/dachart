/**
 * The stacked (non-overlay) indicator panes of one chart pane.
 * TradingView caps a chart at 6 stacked indicator panes; the cap is
 * enforced where sub-panes are admitted, so an over-cap study is
 * refused with a notice instead of squeezing the stack.
 */
import { MAX_INDICATOR_PANES } from "@dachart/shared/layout.js"

export { MAX_INDICATOR_PANES }

export interface SubPaneStack {
  /** Entry ids admitted to the stack, in display order. */
  readonly admitted: readonly string[]
  /** True when at least one entry was refused by the cap. */
  readonly capHit: boolean
}

export function buildSubPaneStack(entryIds: readonly string[]): SubPaneStack {
  return {
    admitted: entryIds.slice(0, MAX_INDICATOR_PANES),
    capHit: entryIds.length > MAX_INDICATOR_PANES,
  }
}
