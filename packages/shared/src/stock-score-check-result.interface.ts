import { type StockScoreValueFormat } from './stock-score-value-format.type.js'

/** One scored check: the input value it ran on, formatted per `format`. */
export interface StockScoreCheckResult {
  readonly key: string
  readonly passed: boolean
  readonly value: number | null
  readonly format: StockScoreValueFormat
  /** A second printed number for pair checks (e.g. EPS TTM beside forward EPS). */
  readonly reference: number | null
  readonly referenceFormat: StockScoreValueFormat | null
}
