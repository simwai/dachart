import { type FundamentalsRowKey } from './fundamentals'

export interface FundamentalsRow {
  readonly key: FundamentalsRowKey
  /** The formatted value, or undefined when the source named none (the row renders a dash). */
  readonly value: string | undefined
}
