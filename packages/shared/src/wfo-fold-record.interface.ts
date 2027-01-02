import { type PineTradeView } from './pine-trade-view.interface.js'
import { type PineInputValue } from './pine-input-value.type.js'
import { type WfoMetricsSummary } from './wfo-metrics-summary.interface.js'
import { type WfoPersistedTrial } from './wfo-persisted-trial.interface.js'
import { type WfoFoldGate } from './wfo-fold-gate.type.js'

export interface WfoFoldRecord {
  readonly index: number
  readonly trainStartMs: number
  readonly trainEndMs: number
  readonly oosStartMs: number
  readonly oosEndMs: number
  readonly candidateCount: number
  readonly candidatesErrored: number
  /** Best finite train score after each evaluation, in evaluation
   * order (null until the first scoreable candidate). */
  readonly curve?: ReadonlyArray<number | null>
  /** The winner's full input record (all inputs, not only varied). */
  readonly winnerInputs: Readonly<Record<string, PineInputValue>> | null
  readonly winnerVaried: Readonly<Record<string, PineInputValue>>
  readonly trainScore: number | null
  readonly gate: WfoFoldGate
  readonly oos: WfoMetricsSummary | null
  /** Net funding for the fold's counted trades; null = not covered. */
  readonly funding: number | null
  readonly trades: readonly PineTradeView[]
  readonly partial: boolean
  // Optional because records stored before trial retention existed
  // carry no trials; their map view shows the empty state instead
  // of a backfill that was never measured.
  readonly trials?: readonly WfoPersistedTrial[]
  // True when the fold scored more trials than the persistence cap
  // and only the top trials by score were stored.
  readonly trialsTruncated?: boolean
}
