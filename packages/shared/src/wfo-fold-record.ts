import { type PineTradeView } from "./pine-trade-view.js"
import { type PineInputValue } from "./pine.js"
import { type WfoMetricsSummary } from "./wfo-metrics-summary.js"
import { type WfoFoldGate } from "./wfo.js"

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
  readonly curve?: readonly (number | null)[]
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
}
