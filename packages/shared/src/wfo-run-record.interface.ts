import { type PineEquityPoint } from './pine-equity-point.interface.js'
import { type PineInputValue } from './pine-input-value.type.js'
import { type PineTradeView } from './pine-trade-view.interface.js'
import { type WfoFoldRecord } from './wfo-fold-record.interface.js'
import { type WfoMetricsSummary } from './wfo-metrics-summary.interface.js'
import { type WfoConfig } from './wfo.js'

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
  // The run's un-varied inputs, stored once so any persisted trial's
  // full input record can be rebuilt as {...baseInputs, ...varied}
  // without duplicating it per trial. Optional for records stored
  // before trial retention existed.
  readonly baseInputs?: Readonly<Record<string, PineInputValue>>
  readonly coverage: 'complete' | 'cancelled'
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
  /** True when a sampled search enumerated the whole space because
   * it fit inside the budget: the run is an exhaustive grid. */
  readonly exhaustive?: boolean
}
