import { type PineRunRequest } from './pine-run-request.interface.js'
import { type PineRunResult } from './pine-run-result.interface.js'
import { computeStrategyMetrics } from './strategy-metrics-helpers.js'

/**
 * Attach the run's strategy metrics inside the worker when the
 * request asked for them. Scoring is the one piece of per-trial
 * work the walk-forward runner used to repeat on the UI thread for
 * every result the pool returned — over a full-length equity curve
 * per trial, that was the chunk of main-thread blocking between
 * trials on a phone. The worker has the result and the candles at
 * hand, so it computes the metrics once, where the run happened;
 * a request without a metrics timeframe gets its result back
 * untouched (same object, no metrics field).
 */
export function withRunMetrics(request: PineRunRequest, result: PineRunResult): PineRunResult {
  if (request.metricsTimeframe === undefined) {
    return result
  }
  return {
    ...result,
    metrics: computeStrategyMetrics(result, {
      timeframe: request.metricsTimeframe,
      candles: request.candles,
    }),
  }
}
