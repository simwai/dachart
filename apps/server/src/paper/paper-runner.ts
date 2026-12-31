import { Session } from "openpinescript"
import { err, from, ok, type Result } from "super-result"

import type { Candle } from "@dachart/shared/candle.js"
import { PINE_PROTOCOL_VERSION, toPineTimeframe, type PineInputValue } from "@dachart/shared/pine.js"
import { type PineHostData } from "@dachart/shared/pine-host-data-interface.js"
import { type PineInputView } from "@dachart/shared/pine-input-view.js"
import { type PinePropertyView } from "@dachart/shared/pine-property-view.js"
import { type PineRunResult } from "@dachart/shared/pine-run-result.js"
import { parseMissingSecurities } from "@dachart/shared/pine-host-data.js"
import { runPineScript, toInputView, toPropertyView } from "@dachart/shared/pine-runner.js"
import { type PineHostChartContext } from "../data/pine-host-chart-context.js"
import { type PineHostDataService } from "../data/pine-host-data-service.js"
import type { TesterProperties } from "@dachart/shared/tester-properties.js"
import { toPropertyOverrideRecord } from "@dachart/shared/tester-properties.js"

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
  hostData?: PineHostData,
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
      ...(hostData !== undefined ? { hostData } : {}),
    }),
  )
}

/**
 * The two-pass form of `runStrategy`: a first run reports which
 * `request.security` series the host never supplied, the host-data
 * service fetches exactly those, and a second run computes with
 * them. A script that asks for nothing external costs exactly the
 * one run it always cost.
 */
export async function runStrategyWithHostData(
  source: string,
  symbolId: string,
  timeframe: string,
  candles: readonly Candle[],
  inputs: Readonly<Record<string, PineInputValue>>,
  properties: TesterProperties,
  hostDataService: PineHostDataService | undefined,
  chartSource?: Candle["source"],
): Promise<Result<PineRunResult, Error>> {
  const first = runStrategy(source, symbolId, timeframe, candles, inputs, properties)
  if (!first.ok || hostDataService === undefined) {
    return first
  }
  const missing = parseMissingSecurities(first.value.warnings)
  const firstCandle = candles[0]
  const lastCandle = candles[candles.length - 1]
  if (missing.length === 0 || firstCandle === undefined || lastCandle === undefined) {
    return first
  }
  const chart: PineHostChartContext = {
    symbolId,
    timeframe,
    ...(chartSource !== undefined ? { source: chartSource } : {}),
    firstTimeMs: firstCandle.timeMs,
    lastTimeMs: lastCandle.timeMs,
  }
  const hostData = await hostDataService.fetchSecurities(missing, chart)
  if (hostData.securities === undefined || hostData.securities.length === 0) {
    return first
  }
  return runStrategy(source, symbolId, timeframe, candles, inputs, properties, hostData)
}
