import { type AnalystConsensusLabel } from './analyst-consensus-label.type.js'

export interface AnalystConsensusResult {
  readonly opinions: number | null
  /** True below the minimum opinion count: the UI shows the gate line and nothing else. */
  readonly gated: boolean
  readonly recommendationMean: number | null
  readonly label: AnalystConsensusLabel | null
  readonly strongBuy: number | null
  readonly buy: number | null
  readonly hold: number | null
  readonly sell: number | null
  readonly strongSell: number | null
  readonly targetMeanPrice: number | null
  /** Mean target against the current price as a fraction (0.12 means 12% above). */
  readonly targetUpside: number | null
}
