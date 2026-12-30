import { from, type Result } from "super-result"

import { crossedLevel, lastClosedPair } from "../../shared/alert.js"
import { timeframeMs, type Candle } from "../../shared/candle.js"
import type { AlertService } from "../workspace/alert-service.js"
import { type PriceAlertRecord } from "../workspace/price-alert-record.js"

export interface AlertCandleSource {
  cryptoHistory(
    symbolId: string,
    timeframe: string,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>>
}

const POLL_INTERVAL_MS = 60_000
const HISTORY_LIMIT = 5

interface SeriesGroup {
  readonly symbolId: string
  readonly timeframe: string
}

export class AlertEvaluator {
  private readonly _alerts: AlertService
  private readonly _candles: AlertCandleSource
  private _timer: ReturnType<typeof setInterval> | undefined
  private _running = false

  constructor(alerts: AlertService, candles: AlertCandleSource) {
    this._alerts = alerts
    this._candles = candles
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
    // A slow upstream must not stack runs: the next tick re-reads with
    // fresher candles anyway, so a skipped tick loses nothing.
    if (this._running) {
      return
    }
    this._running = true
    try {
      const listed = await from(this._alerts.listActive())
      if (!listed.ok) {
        return
      }
      const groups = new Map<string, SeriesGroup>()
      for (const alert of listed.value) {
        groups.set(`${alert.symbolId}|${alert.timeframe}`, {
          symbolId: alert.symbolId,
          timeframe: alert.timeframe,
        })
      }
      for (const group of groups.values()) {
        await from(this._evaluateGroup(listed.value, group, nowMs))
      }
    } finally {
      this._running = false
    }
  }

  private async _evaluateGroup(
    active: readonly PriceAlertRecord[],
    group: SeriesGroup,
    nowMs: number,
  ): Promise<void> {
    const step = timeframeMs(group.timeframe)
    if (step === undefined) {
      return
    }
    const result = await this._candles.cryptoHistory(group.symbolId, group.timeframe, HISTORY_LIMIT)
    if (!result.ok) {
      return
    }
    const pair = lastClosedPair(result.value, step, nowMs)
    if (pair === undefined) {
      return
    }
    for (const alert of active) {
      if (alert.symbolId !== group.symbolId || alert.timeframe !== group.timeframe) {
        continue
      }
      if (crossedLevel(alert.condition, alert.level, pair.previous.close, pair.latest.close)) {
        await this._alerts.recordTrigger(alert.id, pair.latest.close)
      }
    }
  }
}
