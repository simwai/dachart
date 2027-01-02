import { type PineCandle } from './pine-candle.interface.js'
import { type PreparedPineRun } from './pine-prepared-run.type.js'
import { type PineRunRequest } from './pine-run-request.interface.js'
import { type PineRunResult } from './pine-run-result.interface.js'
import { executePineRun, preparePineRun } from './pine-runner.js'
import { type PineSessionRunner } from './pine-session-runner-interface.interface.js'

interface CachedSession {
  readonly key: string
  readonly candles: readonly PineCandle[]
  readonly prepared: PreparedPineRun
}

/**
 * Everything that decides whether a prepared session may serve a
 * request, as one comparable string — everything except the candles
 * (compared field by field below; they are the bulk of a request)
 * and the input overrides (the one thing a batch varies). The lean
 * flag is absent on purpose: it only steers the projection, which
 * the execution reads from the current request. A field left out
 * here would let a session set up for one run answer for another,
 * so the list is deliberately exhaustive over the request's
 * remaining fields; a mismatch is always safe, it only costs a
 * fresh prepare.
 */
function sessionKey(request: PineRunRequest): string {
  const libraries = Object.entries(request.libraries ?? {})
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([path, source]) => `${path}\n${source}`)
    .join('\n')
  return [
    String(request.protocolVersion),
    request.source,
    request.symbol,
    request.timeframe,
    JSON.stringify(request.symbolInfo ?? null),
    JSON.stringify(request.properties ?? null),
    libraries,
    JSON.stringify(request.hostData ?? null),
  ].join('\n---\n')
}

/**
 * Field-by-field candle equality. A structural shortcut (length,
 * first/last time, a sample) could call two different series equal
 * and let a session answer for a window it was not set up on; the
 * full comparison costs microseconds next to a run's hundreds of
 * milliseconds, so there is no reason to approximate. A NaN field
 * compares unequal, which only costs a fresh prepare.
 */
function sameCandles(left: readonly PineCandle[], right: readonly PineCandle[]): boolean {
  if (left.length !== right.length) {
    return false
  }
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index] as PineCandle
    const b = right[index] as PineCandle
    if (
      a.time !== b.time ||
      a.open !== b.open ||
      a.high !== b.high ||
      a.low !== b.low ||
      a.close !== b.close ||
      a.volume !== b.volume
    ) {
      return false
    }
  }
  return true
}

/**
 * Whether a prepared run may be kept for the next request. A ready
 * run whose every overridable input has a scalar default can be
 * re-seeded exactly (see executePineRun's reset contract); one with
 * an `na`-default input cannot, because the value a fresh session
 * seeds for it has no scalar form the runner could restore — so it
 * is prepared fresh per run instead of risking a leaked value.
 * Failure variants are deterministic per setup and always reusable.
 */
function isReusable(prepared: PreparedPineRun): boolean {
  if (prepared.kind !== 'ready') {
    return true
  }
  return Object.keys(prepared.inputDefaults).length === prepared.overridableIds.size
}

/**
 * One cached session, replaced whenever a request does not match
 * it. A batch is a long run of same-setup candidates (a fold's
 * train grid, an optimiser's whole space), so a single entry is
 * where the win is; the runs between batches (a winner's OOS
 * re-measurement on other candles) simply prepare fresh, as they
 * always have.
 */
export function createPineSessionRunner(): PineSessionRunner {
  let cached: CachedSession | undefined
  return {
    run(request: PineRunRequest): PineRunResult {
      const startedAt = Date.now()
      const key = sessionKey(request)
      if (
        cached !== undefined &&
        cached.key === key &&
        sameCandles(cached.candles, request.candles)
      ) {
        return executePineRun(cached.prepared, request, startedAt, true)
      }
      const prepared = preparePineRun(request)
      cached = isReusable(prepared) ? { key, candles: request.candles, prepared } : undefined
      return executePineRun(prepared, request, startedAt, true)
    },
  }
}
