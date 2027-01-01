import { type PineRunRequest } from './pine-run-request.interface.js'
import { type PineRunResult } from './pine-run-result.interface.js'

/**
 * A stateful Pine runner for batch consumers (walk-forward and the
 * optimiser): consecutive requests that differ only in their input
 * overrides share one prepared session — compiled once, executed per
 * candidate — while any other difference (source, candles, symbol,
 * timeframe, symbol info, properties, libraries, host data) prepares
 * a fresh session, exactly as `runPineScript` would. Results are
 * identical to `runPineScript`'s for every request; the equivalence
 * is pinned by tests/pine-session-runner.test.ts.
 */
export interface PineSessionRunner {
  run(request: PineRunRequest): PineRunResult
}
