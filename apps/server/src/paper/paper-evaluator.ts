import { from } from 'super-result'

import { closedSeries } from '@dachart/shared/alert.js'

import { timeframeMs } from '@dachart/shared/candle-helpers.js'
import { type Candle } from '@dachart/shared/candle.interface.js'
import { type CandleSource } from '@dachart/shared/candle-schemas.js'

import type { PineInputValue } from '@dachart/shared/pine.js'
import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'

import type { PaperPosition } from '@dachart/shared/paper.js'

import type { TesterProperties } from '@dachart/shared/tester-properties.js'

import { type PineHostDataService } from '../data/pine-host-data-service.js'

import { PaperExecutionAdapter } from './paper-execution-adapter.js'

import { type OrderIntent } from './order-intent.interface.js'

import { type PaperLedgerView } from './paper-ledger-view.interface.js'

import { type PaperInstanceEntity } from './paper-instance-entity.js'

import { runStrategyWithHostData } from './paper-runner.js'

import { groupKeyOf, type PaperService } from './paper-service.js'

import { type BookedEvent } from './booked-event.interface.js'

import { type BookedFunding } from './booked-funding.interface.js'

import { type BookedPosition } from './booked-position.interface.js'

import { type BookedTrade } from './booked-trade.interface.js'

import { type EvaluationBooking } from './evaluation-booking.interface.js'

import { type PaperCandleSource } from './paper-candle-source.interface.js'

import { type PaperFundingSource } from './paper-funding-source.interface.js'

import { type PaperEvaluatorConfig } from './paper-evaluator-config.interface.js'

const MAX_CONCURRENT_GROUPS = 2

/** A bar counts as published a moment after it closes: the wake-up
 * is aimed just past the close so the source has the closed bar. */
const NEXT_CLOSE_BUFFER_MS = 2_000

const MIN_SCHEDULE_DELAY_MS = 250

interface RunGroup {
  readonly key: string
  readonly instances: PaperInstanceEntity[]
}

/**
 * The delay until the soonest next bar close among the given
 * timeframes, aimed just past the close (the buffer lets the source
 * publish the bar), floored so a close in the past never spins the
 * loop and capped by the fallback heartbeat.
 */
export function nextCloseDelayMs(
  timeframes: readonly string[],
  nowMs: number,
  fallbackMs: number,
): number {
  let delay = fallbackMs
  for (const timeframe of timeframes) {
    const step = timeframeMs(timeframe)
    if (step === undefined) {
      continue
    }
    const nextClose = (Math.floor(nowMs / step) + 1) * step + NEXT_CLOSE_BUFFER_MS
    delay = Math.min(delay, Math.max(MIN_SCHEDULE_DELAY_MS, nextClose - nowMs))
  }
  return delay
}

function priceAtOrBefore(candles: readonly Candle[], timeMs: number): number | undefined {
  let found: number | undefined
  for (const candle of candles) {
    if (candle.timeMs <= timeMs) {
      found = candle.close
    } else {
      break
    }
  }
  return found
}

function toPosition(result: PineRunResult): PaperPosition | null {
  const open = result.openPosition
  if (open === undefined || open.entryTimeMs === undefined) {
    // Without an entry time the position cannot be placed against
    // the booking floor or a funding window, so it is not booked.
    return null
  }
  return {
    direction: open.size > 0 ? 'long' : 'short',
    qty: Math.abs(open.size),
    avgPrice: open.avgPrice,
    entryTimeMs: open.entryTimeMs,
    entryBarMs: open.entryTimeMs,
  }
}

function ledgerViewOf(
  instance: PaperInstanceEntity,
  booked: { position: BookedPosition | null },
  newTrades: readonly BookedTrade[],
): PaperLedgerView {
  return {
    async fillForIntent(intentId: string) {
      if (booked.position !== null && booked.position.intentId === intentId) {
        return {
          intentId,
          filledAtMs: booked.position.entryTimeMs,
          price: booked.position.avgPrice,
          qty: booked.position.qty,
          fee: 0,
        }
      }
      for (const trade of newTrades) {
        if (
          intentId ===
          `${instance.id}:${trade.engineTradeId}:${trade.entryTimeMs}:${trade.exitTimeMs}:entry`
        ) {
          return {
            intentId,
            filledAtMs: trade.entryTimeMs,
            price: trade.entryPrice,
            qty: trade.qty,
            fee: 0,
          }
        }
        if (intentId === trade.intentId) {
          return {
            intentId,
            filledAtMs: trade.exitTimeMs,
            price: trade.exitPrice,
            qty: trade.qty,
            fee: 0,
          }
        }
      }
      return undefined
    },
    async position() {
      return booked.position === null
        ? { qty: 0, avgPrice: 0 }
        : {
            qty: booked.position.direction === 'long' ? booked.position.qty : -booked.position.qty,
            avgPrice: booked.position.avgPrice,
          }
    },
    async balance() {
      return { cash: instance.cash, currency: instance.currency }
    },
  }
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

/**
 * The alert evaluator's loop with a fuller result: every running
 * instance group gets one full re-run over the closed series, and
 * each instance books the trades its ledger has not seen yet.
 * Evaluation is a pure function of (source, inputs, properties,
 * candles), so a missed wake-up is not a missed trade — the next
 * evaluation's diff simply spans more bars.
 *
 * The schedule is per-group next-close timing (spec §11): after each
 * pass the loop sleeps until the soonest bar close among the
 * timeframes that actually have instances, capped by the configured
 * heartbeat so a stalled group still retries. A 15m group therefore
 * wakes at its closes instead of every 30 s, and a 1d-only service
 * sleeps until the daily close.
 */
export class PaperEvaluator {
  private readonly _service: PaperService
  private readonly _candles: PaperCandleSource
  private readonly _funding: PaperFundingSource
  private readonly _config: PaperEvaluatorConfig
  private readonly _hostData: PineHostDataService | undefined
  private _timer: ReturnType<typeof setTimeout> | undefined
  private _active = false
  private _running = false

  constructor(
    service: PaperService,
    candles: PaperCandleSource,
    funding: PaperFundingSource,
    config: PaperEvaluatorConfig,
    hostData?: PineHostDataService,
  ) {
    this._service = service
    this._candles = candles
    this._funding = funding
    this._config = config
    this._hostData = hostData
  }

  start(): void {
    if (this._active) {
      return
    }
    this._active = true
    void from(this._loop())
  }

  stop(): void {
    this._active = false
    if (this._timer !== undefined) {
      clearTimeout(this._timer)
      this._timer = undefined
    }
  }

  private async _loop(): Promise<void> {
    await from(this.evaluateOnce(Date.now()))
    if (!this._active) {
      return
    }
    const delay = await this._delayUntilNextClose()
    if (!this._active) {
      return
    }
    this._timer = setTimeout(() => {
      void from(this._loop())
    }, delay)
  }

  private async _delayUntilNextClose(): Promise<number> {
    const timeframes = await from(this._service.listActiveTimeframes())
    if (!timeframes.ok) {
      return this._config.tickMs
    }
    return nextCloseDelayMs(timeframes.value, Date.now(), this._config.tickMs)
  }

  async evaluateOnce(nowMs: number): Promise<void> {
    if (this._running) {
      return
    }
    this._running = true
    try {
      const running = await this._service.listRunning()
      const groups = new Map<string, PaperInstanceEntity[]>()
      for (const instance of running) {
        const key = groupKeyOf(instance)
        const group = groups.get(key)
        if (group) {
          group.push(instance)
        } else {
          groups.set(key, [instance])
        }
      }
      const queue = [...groups.entries()].map(([key, instances]) => ({ key, instances }))
      const workers: Promise<void>[] = []
      for (let index = 0; index < Math.min(MAX_CONCURRENT_GROUPS, queue.length); index += 1) {
        workers.push(
          (async () => {
            for (;;) {
              const group = queue.shift()
              if (group === undefined) {
                return
              }
              // One group's failure must not starve the rest of the tick.
              await from(this._evaluateGroup(group, nowMs))
            }
          })(),
        )
      }
      await Promise.all(workers)
    } finally {
      this._running = false
    }
  }

  private async _evaluateGroup(group: RunGroup, nowMs: number): Promise<void> {
    const first = group.instances[0]
    if (first === undefined) {
      return
    }
    const step = timeframeMs(first.timeframe)
    if (step === undefined) {
      return
    }
    const source = first.source as CandleSource
    const history = await this._candles.cryptoHistory(
      first.symbolId,
      first.timeframe,
      this._config.warmupBars,
      source,
    )
    if (!history.ok) {
      for (const instance of group.instances) {
        await this._service.recordEvaluationError(
          instance.id,
          `Candles unavailable for ${first.symbolId} ${first.timeframe}.`,
        )
      }
      return
    }
    const closed = closedSeries(history.value, step, nowMs)
    const latest = closed[closed.length - 1]
    if (latest === undefined) {
      return
    }
    const pending = group.instances.filter(
      (instance) =>
        instance.lastEvaluatedBarMs === null || instance.lastEvaluatedBarMs < latest.timeMs,
    )
    if (pending.length === 0) {
      return
    }
    const inputs = parseJson<Record<string, PineInputValue>>(first.inputs, {})
    const properties = parseJson<TesterProperties>(first.properties, {})
    const startedAt = Date.now()
    const run = await runStrategyWithHostData(
      first.sourceSnapshot,
      first.symbolId,
      first.timeframe,
      closed,
      inputs,
      properties,
      this._hostData,
      source,
    )
    if (!run.ok) {
      for (const instance of pending) {
        await this._service.recordEvaluationError(instance.id, 'The strategy run failed.')
      }
      return
    }
    const result = run.value
    const firstError = result.errors.find((error) => error.severity === 'error')
    if (firstError !== undefined) {
      // The watermark stays: a failing script stalls its own group
      // instead of silently skipping bars it never evaluated.
      for (const instance of pending) {
        await this._service.recordEvaluationError(
          instance.id,
          `The strategy fails to run: ${firstError.message}`,
        )
      }
      return
    }
    const elapsedMs = Date.now() - startedAt
    if (elapsedMs > this._config.maxRunMs) {
      for (const instance of pending) {
        await this._service.recordEvaluationError(
          instance.id,
          `The strategy run took ${elapsedMs} ms, over the ${this._config.maxRunMs} ms budget.`,
        )
      }
      return
    }
    for (const instance of pending) {
      await from(this._bookInstance(instance, result, closed, latest, step))
    }
  }

  private async _bookInstance(
    instance: PaperInstanceEntity,
    result: PineRunResult,
    closed: readonly Candle[],
    latest: Candle,
    step: number,
  ): Promise<void> {
    const booked = await this._service.bookedState(instance.id)
    const strategyPosition = toPosition(result)
    // A stopping instance is winding down (spec §12.2): it books
    // exactly one more trade — the exit of the position it actually
    // holds — and nothing else the strategy does from here is its.
    const windingDown = instance.status === 'stopping'
    const bookedPosition = booked.position
    if (instance.startedBarMs === null) {
      // First evaluation after start: the warmup run establishes the
      // strategy's state and the equity baseline, and books nothing —
      // history the instance never saw live is not its track record.
      await this._service.bookEvaluation(instance.id, {
        trades: [],
        funding: [],
        fundingIncomplete: false,
        position: null,
        strategyPosition,
        markPrice: latest.close,
        watermarkMs: latest.timeMs,
        startedBarMs: latest.timeMs,
        events: [],
      })
      return
    }
    const floor = instance.startedBarMs
    const intents: OrderIntent[] = []
    const newTrades: BookedTrade[] = []
    for (const trade of result.trades) {
      if (trade.entryTimeMs <= floor) {
        continue
      }
      const key = `${trade.entryTimeMs}|${trade.exitTimeMs}|${trade.direction}`
      if (booked.tradeKeys.has(key)) {
        continue
      }
      if (
        windingDown &&
        (bookedPosition === null ||
          trade.entryTimeMs !== bookedPosition.entryTimeMs ||
          trade.direction !== bookedPosition.direction)
      ) {
        continue
      }
      // The engine's trade id is the entry order's name, shared by
      // every trade that entry ever opens — the intent id therefore
      // carries the trade's own times, which are what make it unique
      // (and keep it stable across re-delivered evaluations).
      const tradeRef = `${trade.id}:${trade.entryTimeMs}:${trade.exitTimeMs}`
      const entryIntent: OrderIntent = {
        instanceId: instance.id,
        intentId: `${instance.id}:${tradeRef}:entry`,
        side: trade.direction === 'long' ? 'buy' : 'sell',
        qty: trade.qty,
        kind: 'entry',
        reasonBarTimeMs: trade.entryTimeMs - step,
        fillTimeMs: trade.entryTimeMs,
        engineRefPrice: trade.entryPrice,
        engineTradeId: trade.id,
      }
      const exitIntent: OrderIntent = {
        instanceId: instance.id,
        intentId: `${instance.id}:${tradeRef}:exit`,
        side: trade.direction === 'long' ? 'sell' : 'buy',
        qty: trade.qty,
        kind: 'exit',
        reasonBarTimeMs: trade.exitTimeMs - step,
        fillTimeMs: trade.exitTimeMs,
        engineRefPrice: trade.exitPrice,
        engineTradeId: trade.id,
      }
      intents.push(entryIntent, exitIntent)
      newTrades.push({
        engineTradeId: trade.id,
        intentId: exitIntent.intentId,
        direction: trade.direction,
        entryTimeMs: trade.entryTimeMs,
        exitTimeMs: trade.exitTimeMs,
        entryPrice: trade.entryPrice,
        exitPrice: trade.exitPrice,
        qty: trade.qty,
        pnl: trade.pnl,
      })
    }
    // The still-open entry is an intent of its own until its trade
    // closes and replaces it in the ledger.
    let position: BookedPosition | null = null
    if (windingDown) {
      // The held position stays booked until its closing trade lands
      // above; a position the strategy opened after the stop request
      // is never adopted. When the closing trade booked, the
      // instance is flat and the service completes the wind-down.
      position = newTrades.length > 0 ? null : bookedPosition
    } else if (strategyPosition !== null && strategyPosition.entryTimeMs > floor) {
      const openIntent: OrderIntent = {
        instanceId: instance.id,
        intentId: `${instance.id}:open:${strategyPosition.entryTimeMs}`,
        side: strategyPosition.direction === 'long' ? 'buy' : 'sell',
        qty: strategyPosition.qty,
        kind: 'entry',
        reasonBarTimeMs: strategyPosition.entryTimeMs - step,
        fillTimeMs: strategyPosition.entryTimeMs,
        engineRefPrice: strategyPosition.avgPrice,
        engineTradeId: `open:${strategyPosition.entryTimeMs}`,
      }
      intents.push(openIntent)
      position = { ...strategyPosition, intentId: openIntent.intentId }
    }
    const adapter = new PaperExecutionAdapter(ledgerViewOf(instance, booked, newTrades))
    const executed = await adapter.execute(intents)
    if (!executed.ok) {
      await this._service.recordEvaluationError(instance.id, 'The paper adapter failed.')
      return
    }
    const funding = await this._settleFunding(
      instance,
      newTrades,
      position,
      booked.settledFundingMs,
      closed,
      latest,
    )
    const events: BookedEvent[] = [...funding.events]
    if (instance.lastEvaluatedBarMs !== null) {
      const newBars = Math.round((latest.timeMs - instance.lastEvaluatedBarMs) / step)
      if (newBars > 1) {
        events.push({
          type: 'replayed',
          detail: { bars: newBars, fillsBooked: newTrades.length },
        })
        const actual = closed.filter(
          (candle) =>
            instance.lastEvaluatedBarMs !== null &&
            candle.timeMs > instance.lastEvaluatedBarMs &&
            candle.timeMs <= latest.timeMs,
        ).length
        if (actual < newBars) {
          events.push({ type: 'gap', detail: { expectedBars: newBars, actualBars: actual } })
        }
      }
    }
    const booking: EvaluationBooking = {
      trades: newTrades,
      funding: funding.lines,
      fundingIncomplete: funding.incomplete,
      position,
      strategyPosition,
      markPrice: latest.close,
      watermarkMs: latest.timeMs,
      events,
    }
    await this._service.bookEvaluation(instance.id, booking)
  }

  /**
   * Funding for every holding segment this evaluation touches: each
   * newly closed trade's full window, plus the open position's window
   * up to the latest closed bar. Amounts follow the tester's formula —
   * sign by direction, rate x qty x last bar close at or before the
   * settlement — computed per settlement so the ledger can show them
   * as line items.
   */
  private async _settleFunding(
    instance: PaperInstanceEntity,
    newTrades: readonly BookedTrade[],
    position: BookedPosition | null,
    settledAlready: ReadonlySet<number>,
    closed: readonly Candle[],
    latest: Candle,
  ): Promise<{ lines: BookedFunding[]; incomplete: boolean; events: BookedEvent[] }> {
    const segments: {
      direction: 'long' | 'short'
      qty: number
      entryMs: number
      exitMs: number
    }[] = newTrades.map((trade) => ({
      direction: trade.direction,
      qty: trade.qty,
      entryMs: trade.entryTimeMs,
      exitMs: trade.exitTimeMs,
    }))
    if (position !== null) {
      segments.push({
        direction: position.direction,
        qty: position.qty,
        entryMs: position.entryTimeMs,
        // The window ends at the last closed bar, not the next one:
        // a settlement is priced off the last bar close at or before
        // it, and a later settlement's price bar has not closed yet.
        exitMs: latest.timeMs,
      })
    }
    const lines: BookedFunding[] = []
    const events: BookedEvent[] = []
    let incomplete = false
    const source = instance.source as CandleSource
    for (const segment of segments) {
      const history = await this._funding.history(
        instance.symbolId,
        segment.entryMs,
        segment.exitMs,
        source,
      )
      if (!history.ok) {
        incomplete = true
        events.push({
          type: 'funding-uncovered',
          detail: { entryTimeMs: segment.entryMs, exitTimeMs: segment.exitMs },
        })
        continue
      }
      const receivedSign = segment.direction === 'long' ? -1 : 1
      for (const point of history.value) {
        if (point.timeMs <= segment.entryMs || point.timeMs > segment.exitMs) {
          continue
        }
        if (
          settledAlready.has(point.timeMs) ||
          lines.some((line) => line.settledAtMs === point.timeMs)
        ) {
          continue
        }
        const price = priceAtOrBefore(closed, point.timeMs)
        if (price === undefined) {
          incomplete = true
          lines.push({ settledAtMs: point.timeMs, rate: point.rate, price: 0, amount: null })
          continue
        }
        lines.push({
          settledAtMs: point.timeMs,
          rate: point.rate,
          price,
          amount: receivedSign * point.rate * segment.qty * price,
        })
      }
    }
    return { lines, incomplete, events }
  }
}
