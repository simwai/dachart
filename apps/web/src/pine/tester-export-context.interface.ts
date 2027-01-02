import { type PinePropertyView } from '@dachart/shared/pine-property-view.interface.js'

// The tester export exists so a result can be talked about honestly
// away from the screen, so it carries the same disclosure blocks the
// Results view renders, computed by the same shared functions. What a
// tester run cannot supply stays "not supplied": its trades carry
// money P&L without a per-trade risk figure, so there is no R, and
// without R the outlier and cost-share figures do not exist.

export interface TesterExportContext {
  readonly strategyName: string
  readonly symbolId: string | undefined
  readonly source: string | undefined
  readonly timeframe: string | undefined
  readonly exportedAt: Date
  /**
   * Funding per trade, aligned with the result's trade order; null
   * where a trade has no settled funding figure. Absent when the
   * tester tracks no funding for this result at all.
   */
  readonly fundingByTrade?: ReadonlyArray<number | null> | undefined
  /** Total funding over the result; null when not available. */
  readonly fundingTotal?: number | null | undefined
  /**
   * The effective strategy properties of the run, so the export's
   * origin block states the capital and cost basis the result was
   * measured on. Absent for results that carry none (studies).
   */
  readonly properties?: readonly PinePropertyView[] | undefined
}
