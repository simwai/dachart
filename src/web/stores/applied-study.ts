import { type PineCandle } from "../../shared/pine-candle.js"
import { type PineRunResult } from "../../shared/pine-run-result.js"

/** One applied study instance on a pane, keyed by its layout instance id. */
export interface AppliedStudy {
  readonly id: string
  readonly result: PineRunResult
  readonly candles: readonly PineCandle[]
}
