import { type PineInputValue } from './pine-input-value.type.js'
import { type WfoMetricsSummary } from './wfo-metrics-summary.interface.js'

// The lean form a scored trial takes on a stored run record: the
// full input record is deliberately absent, because a record can
// hold thousands of trials and the un-varied inputs are identical
// for all of them — they live once on the record as baseInputs and
// a trial's full inputs are reconstructed from the two.
export interface WfoPersistedTrial {
  readonly varied: Readonly<Record<string, PineInputValue>>
  readonly tuple: readonly number[]
  readonly score: number | null
  readonly metrics: WfoMetricsSummary | null
}
