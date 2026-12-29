import { Session } from "openpinescript"
import { err, from, ok, type Result } from "super-result"

import type { Candle } from "../../shared/candle.js"
import {
  PINE_PROTOCOL_VERSION,
  toPineTimeframe,
  type PineInputValue,
  type PineInputView,
  type PinePropertyView,
  type PineRunResult,
} from "../../shared/pine.js"
import { runPineScript, toInputView, toPropertyView } from "../../shared/pine-runner.js"
import type { TesterProperties } from "../../shared/tester-properties.js"
import { toPropertyOverrideRecord } from "../../shared/tester-properties.js"

export interface ScriptInspection {
  readonly kind: string | undefined
  readonly title: string | undefined
  readonly currency: string | undefined
  readonly inputs: readonly PineInputView[]
  readonly properties: readonly PinePropertyView[]
  readonly errors: readonly string[]
}

/**
 * Compile-only inspection: what a script declares (kind, currency,
 * inputs, property views) without running it on market data. Creation
 * validation reads the strategy test from here — only the engine
 * knows whether a script is a strategy.
 */
export function inspectScript(source: string): Result<ScriptInspection, Error> {
  const session = new Session()
  const compiledAttempt = from(() => session.compile(source, { libraries: {} }))
  if (!compiledAttempt.ok) {
    return err(compiledAttempt.error)
  }
  const compiled = compiledAttempt.value
  return ok({
    kind: compiled.meta?.kind,
    title: compiled.meta?.title,
    currency: compiled.meta?.currency,
    inputs: compiled.inputs.map(toInputView),
    properties: compiled.properties.map(toPropertyView),
    errors: compiled.errors
      .filter((error) => error.severity === "error")
      .map((error) => error.message),
  })
}

/**
 * One full re-run over the closed series through the shared
 * projection — the same module the browser tester runs, so a paper
 * trade and a tester trade are the same object by construction.
 */
export function runStrategy(
  source: string,
  symbolId: string,
  timeframe: string,
  candles: readonly Candle[],
  inputs: Readonly<Record<string, PineInputValue>>,
  properties: TesterProperties,
): Result<PineRunResult, Error> {
  const pineTimeframe = toPineTimeframe(timeframe)
  if (pineTimeframe === undefined) {
    return err(new Error(`timeframe ${timeframe} has no Pine spelling`))
  }
  return ok(
    runPineScript({
      protocolVersion: PINE_PROTOCOL_VERSION,
      source,
      symbol: symbolId,
      timeframe: pineTimeframe,
      candles: candles.map((candle) => ({
        time: candle.timeMs,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
      })),
      inputs,
      properties: toPropertyOverrideRecord(properties),
    }),
  )
}
