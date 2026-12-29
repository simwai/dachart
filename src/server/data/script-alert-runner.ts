import { Session } from "openpinescript"
import { err, from, ok, type Result } from "super-result"

import type { Candle } from "../../shared/candle.js"
import { toPineTimeframe } from "../../shared/pine.js"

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
  ): Result<ScriptRunOutcome, Error> {
    const pineTimeframe = toPineTimeframe(timeframe)
    if (pineTimeframe === undefined) {
      return err(new Error(`timeframe ${timeframe} has no Pine spelling`))
    }
    const session = new Session()
    session.setChart({ symbol: symbolId, timeframe: pineTimeframe })

    const compiledAttempt = from(() => session.compile(source, { libraries: {} }))
    if (!compiledAttempt.ok) {
      return ok({ conditions: [], firings: [], errors: [compiledAttempt.error.message] })
    }
    const compiled = compiledAttempt.value
    const compileErrors = compiled.errors
      .filter((error) => error.severity === "error")
      .map((error) => error.message)
    if (compileErrors.length > 0) {
      return ok({ conditions: [], firings: [], errors: compileErrors })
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
      return ok({ conditions: [], firings: [], errors: [runAttempt.error.message] })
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
    })
  }
}
