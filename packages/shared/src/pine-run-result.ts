import { type PineDrawingView } from "./pine-drawing-view.js"
import { type PineEquityPoint } from "./pine-equity-point.js"
import { type PineErrorView } from "./pine-error-view.js"
import { type PineFillView } from "./pine-fill-view.js"
import { type PineInputView } from "./pine-input-view.js"
import { type PineLogView } from "./pine-log-view.js"
import { type PineMetaView } from "./pine-meta-view.js"
import { type PineOpenPositionView } from "./pine-open-position-view.js"
import { type PinePropertyView } from "./pine-property-view.js"
import { type PineSeriesView } from "./pine-series-view.js"
import { type PineSummaryView } from "./pine-summary-view.js"
import { type PineTableView } from "./pine-table-view.js"
import { type PineTradeView } from "./pine-trade-view.js"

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
}
