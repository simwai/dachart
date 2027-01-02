import { from } from 'super-result'

import { logger } from '../logger.js'

import { SCRIPT_ALERT_HISTORY_LIMIT, closedSeries } from '@dachart/shared/alert.js'

import { timeframeMs } from '@dachart/shared/candle-helpers.js'

import { parseMissingSecurities } from '@dachart/shared/pine-host-data.js'

import type { ScriptAlertService } from '../workspace/script-alert-service.js'

import { type ActiveScriptAlert } from '../workspace/active-script-alert.interface.js'

import { type AlertCandleSource } from './alert-candle-source.interface.js'

import { type PineHostDataService } from './pine-host-data-service.js'

import type { ScriptAlertRunner } from './script-alert-runner.js'

const POLL_INTERVAL_MS = 60_000

interface RunGroup {
  readonly key: string
  readonly alerts: ActiveScriptAlert[]
}

/**
 * The script-alert sibling of the price evaluator: same minute tick,
 * same closed-candles discipline, but each alert costs a full script
 * run, so alerts sharing a script, symbol and timeframe share one run.
 */
export class ScriptAlertEvaluator {
  private readonly _alerts: ScriptAlertService
  private readonly _runner: ScriptAlertRunner
  private readonly _candles: AlertCandleSource
  private readonly _hostData: PineHostDataService | undefined
  private _timer: ReturnType<typeof setInterval> | undefined
  private _running = false

  constructor(
    alerts: ScriptAlertService,
    runner: ScriptAlertRunner,
    candles: AlertCandleSource,
    hostData?: PineHostDataService,
  ) {
    this._alerts = alerts
    this._runner = runner
    this._candles = candles
    this._hostData = hostData
  }

  start(): void {
    if (this._timer !== undefined) {
      return
    }
    this._timer = setInterval(() => {
      void from(this.evaluateOnce(Date.now()))
    }, POLL_INTERVAL_MS)
  }

  stop(): void {
    if (this._timer !== undefined) {
      clearInterval(this._timer)
      this._timer = undefined
    }
  }

  async evaluateOnce(nowMs: number): Promise<void> {
    if (this._running) {
      return
    }
    this._running = true
    try {
      const active = await from(this._alerts.listActive())
      if (!active.ok) {
        return
      }
      const groups = new Map<string, ActiveScriptAlert[]>()
      for (const alert of active.value) {
        const key = `${alert.scriptId}|${alert.symbolId}|${alert.timeframe}`
        const group = groups.get(key)
        if (group) {
          group.push(alert)
        } else {
          groups.set(key, [alert])
        }
      }
      for (const [key, groupAlerts] of groups) {
        // One alert's failure must not starve the rest of the tick,
        // least of all another user's alerts.
        await from(this._evaluateGroup({ key, alerts: groupAlerts }, nowMs))
      }
    } finally {
      this._running = false
    }
  }

  private async _evaluateGroup(group: RunGroup, nowMs: number): Promise<void> {
    const first = group.alerts[0]
    if (first === undefined) {
      return
    }
    const step = timeframeMs(first.timeframe)
    if (step === undefined) {
      return
    }
    const history = await this._candles.cryptoHistory(
      first.symbolId,
      first.timeframe,
      SCRIPT_ALERT_HISTORY_LIMIT,
    )
    if (!history.ok) {
      this._log(`candles unavailable for ${first.symbolId} ${first.timeframe}`)
      return
    }
    const closed = closedSeries(history.value, step, nowMs)
    const latest = closed[closed.length - 1]
    if (latest === undefined) {
      return
    }
    const pending = group.alerts.filter(
      (alert) => alert.lastEvaluatedBarMs === null || alert.lastEvaluatedBarMs < latest.timeMs,
    )
    if (pending.length === 0) {
      return
    }
    let run = this._runner.run(first.source, first.symbolId, first.timeframe, closed)
    if (!run.ok) {
      this._log(`script run failed for alert group ${group.key}`)
      return
    }
    // Second pass, only when the first run names series the host
    // never supplied: fetch those and re-run, so an alert condition
    // over another symbol's data evaluates on data, not on na.
    if (this._hostData !== undefined && run.value.errors.length === 0) {
      const missing = parseMissingSecurities(run.value.warnings)
      const firstCandle = closed[0]
      if (missing.length > 0 && firstCandle !== undefined) {
        const hostData = await this._hostData.fetchSecurities(missing, {
          symbolId: first.symbolId,
          timeframe: first.timeframe,
          firstTimeMs: firstCandle.timeMs,
          lastTimeMs: latest.timeMs,
        })
        if (hostData.securities !== undefined && hostData.securities.length > 0) {
          const second = this._runner.run(
            first.source,
            first.symbolId,
            first.timeframe,
            closed,
            hostData,
          )
          if (second.ok) {
            run = second
          }
        }
      }
    }
    const firstError = run.value.errors[0]
    if (firstError !== undefined) {
      // The bar still counts as evaluated: the script's failure is a
      // property of the script, not of this bar, and re-running it
      // every minute would only repeat the same error.
      this._log(`script for alert group ${group.key} failed to run: ${firstError}`)
      for (const alert of pending) {
        await this._alerts.markEvaluated(alert.id, latest.timeMs)
      }
      return
    }
    const latestIndex = closed.length - 1
    for (const alert of pending) {
      const firing = run.value.firings.find(
        (entry) => entry.title === alert.conditionTitle && entry.barIndex === latestIndex,
      )
      if (firing) {
        await this._alerts.recordTrigger(alert.id, {
          barTimeMs: latest.timeMs,
          title: firing.title,
          message: firing.message,
          price: latest.close,
        })
      } else {
        await this._alerts.markEvaluated(alert.id, latest.timeMs)
      }
    }
  }

  private _log(message: string): void {
    logger.info(`script alert evaluator: ${message}`)
  }
}
