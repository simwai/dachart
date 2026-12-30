import { Session } from "openpinescript"
import { err, from, ok, type Result } from "super-result"

import type { Candle } from "../../shared/candle.js"
import { toPineTimeframe, type PineHostData } from "../../shared/pine.js"
import { maxBarsBackError, maxBarsBackViolation } from "../../shared/pine-host-data.js"

export interface ScriptAlertCondition {
  readonly title: string
  readonly message: string
}

export interface ScriptAlertFiring {
  readonly title: string
  readonly message: string
  readonly barIndex: number
  readonly timeMs: number
}

export interface ScriptRunOutcome {
  readonly conditions: readonly ScriptAlertCondition[]
  readonly firings: readonly ScriptAlertFiring[]
  readonly errors: readonly string[]
  /** The run's warnings verbatim; the host-data two-pass reads its missing series from them. */
  readonly warnings: readonly string[]
}

/**
 * The alert-only read of a Pine run: which alertcondition()s the script
 * declares and which of them fired, per bar. The chart runner projects
 * a run for display and drops both, so the server runs the engine
 * itself here; the engine is DOM-free and already runs in Node.
 */
export class ScriptAlertRunner {
  run(
    source: string,
    symbolId: string,
    timeframe: string,
    candles: readonly Candle[],
    hostData?: PineHostData,
  ): Result<ScriptRunOutcome, Error> {
    const pineTimeframe = toPineTimeframe(timeframe)
    if (pineTimeframe === undefined) {
      return err(new Error(`timeframe ${timeframe} has no Pine spelling`))
    }
    const session = new Session()
    session.setChart({ symbol: symbolId, timeframe: pineTimeframe })
    for (const security of hostData?.securities ?? []) {
      session.provideData(
        security.symbol,
        security.timeframe,
        security.candles.map((candle) => ({
          time: candle.time,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
          volume: candle.volume,
        })),
      )
    }
    for (const rate of hostData?.currencyRates ?? []) {
      session.provideCurrencyRate(
        rate.from,
        rate.to,
        rate.samples.map((sample) => ({ ...sample })),
      )
    }

    const compiledAttempt = from(() => session.compile(source, { libraries: {} }))
    if (!compiledAttempt.ok) {
      return ok({
        conditions: [],
        firings: [],
        errors: [compiledAttempt.error.message],
        warnings: [],
      })
    }
    const compiled = compiledAttempt.value
    const compileErrors = compiled.errors
      .filter((error) => error.severity === "error")
      .map((error) => error.message)
    if (compileErrors.length > 0) {
      return ok({ conditions: [], firings: [], errors: compileErrors, warnings: [] })
    }
    // The same max_bars_back floor the shared runner enforces: an
    // alert script must not compute on values TradingView refuses.
    const violation = maxBarsBackViolation(source)
    if (violation !== undefined) {
      return ok({
        conditions: [],
        firings: [],
        errors: [maxBarsBackError(violation).message],
        warnings: [],
      })
    }

    const runAttempt = from(() =>
      session.runHistory(
        candles.map((candle) => ({
          time: candle.timeMs,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
          volume: candle.volume,
        })),
      ),
    )
    if (!runAttempt.ok) {
      return ok({
        conditions: [],
        firings: [],
        errors: [runAttempt.error.message],
        warnings: [],
      })
    }
    const result = runAttempt.value
    return ok({
      conditions: result.alertConditions.map((condition) => ({
        title: condition.title,
        message: condition.message,
      })),
      firings: result.alerts.map((alert) => ({
        title: alert.title,
        message: alert.message,
        barIndex: alert.bar,
        timeMs: alert.time,
      })),
      errors: result.errors
        .filter((error) => error.severity === "error")
        .map((error) => error.message),
      warnings: result.warnings,
    })
  }
}
