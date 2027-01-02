import { type PineDrawingView } from './pine-drawing-view.interface.js'
import { type PineEquityPoint } from './pine-equity-point.interface.js'
import { type PineErrorView } from './pine-error-view.interface.js'
import { type PineFillView } from './pine-fill-view.interface.js'
import { type PineInputView } from './pine-input-view.interface.js'
import { type PineLogView } from './pine-log-view.interface.js'
import { type PineMetaView } from './pine-meta-view.interface.js'
import { type PineOpenPositionView } from './pine-open-position-view.interface.js'
import { type PinePropertyView } from './pine-property-view.interface.js'
import { type PineSeriesView } from './pine-series-view.interface.js'
import { type PineSummaryView } from './pine-summary-view.interface.js'
import { type PineTableView } from './pine-table-view.interface.js'
import { type PineTradeView } from './pine-trade-view.interface.js'
import { type StrategyMetrics } from './strategy-metrics.interface.js'

export interface PineRunResult {
  readonly protocolVersion: number
  readonly meta: PineMetaView | undefined
  readonly inputs: readonly PineInputView[]
  /** The strategy properties the run used; empty for studies. */
  readonly properties: readonly PinePropertyView[]
  readonly series: readonly PineSeriesView[]
  readonly fills: readonly PineFillView[]
  readonly drawings: readonly PineDrawingView[]
  /** Drawings the engine produced before the cap was applied. */
  readonly drawingsTotal: number
  readonly drawingsCapped: boolean
  /** Final state of every table the script created and did not delete. */
  readonly tables: readonly PineTableView[]
  readonly trades: readonly PineTradeView[]
  readonly openPosition: PineOpenPositionView | undefined
  readonly summary: PineSummaryView | undefined
  readonly equity: readonly PineEquityPoint[]
  readonly errors: readonly PineErrorView[]
  readonly warnings: readonly string[]
  /** The script's `log.*` output, most recent entries up to the cap. */
  readonly logs: readonly PineLogView[]
  /** Log lines the run produced before the cap was applied. */
  readonly logsTotal: number
  readonly logsCapped: boolean
  readonly barsProcessed: number
  readonly elapsedMs: number
  /**
   * Strategy metrics the worker computed over this result when the
   * request asked for them (PineRunRequest.metricsTimeframe). The
   * walk-forward runner scores from these instead of recomputing
   * on the UI thread. Absent on every other run, and dropped when
   * a result is windowed (the window's metrics are its own).
   */
  readonly metrics?: StrategyMetrics
}
