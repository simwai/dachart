import { type PineEquityPoint } from "./pine-equity-point.js"
import { type PineTradeView } from "./pine-trade-view.js"
import { type WfoFoldRecord } from "./wfo-fold-record.js"
import { type WfoMetricsSummary } from "./wfo-metrics-summary.js"
import { type WfoConfig } from "./wfo.js"

export interface WfoRunRecord {
  readonly configHash: string
  readonly createdAtMs: number
  readonly strategyTitle: string
  readonly scriptSourceHash: string
  readonly symbol: string
  readonly timeframe: string
  readonly dataSource: string
  readonly dataStartMs: number
  readonly dataEndMs: number
  readonly barCount: number
  readonly config: WfoConfig
  readonly coverage: "complete" | "cancelled"
  readonly foldsTotal: number
  readonly folds: readonly WfoFoldRecord[]
  readonly stitchedEquity: readonly PineEquityPoint[]
  readonly stitchedTrades: readonly PineTradeView[]
  readonly stitched: WfoMetricsSummary
  /** The static defaults result: its own class, never merged. */
  readonly staticResult: WfoMetricsSummary
  readonly staticTrades: number
  readonly funding: {
    readonly total: number | null
    readonly foldsCovered: number
    readonly foldsTotal: number
  }
  readonly device: { readonly poolSize: number; readonly probeMs: number; readonly wallMs: number }
  readonly droppedTail: boolean
}
