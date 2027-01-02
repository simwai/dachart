import { createHash } from 'node:crypto'

import { err, ok, type Result } from 'super-result'

import { In, IsNull, type EntityManager, type Repository } from 'typeorm'

import { FUNDING_SOURCES, timeframeMs } from '@dachart/shared/candle-helpers.js'

import {
  PAPER_TIMEFRAMES,
  type CreatePaperInstanceRequest,
  type PaperAggregates,
  type PaperDetailResponse,
  type PaperEventView,
  type PaperFundingView,
  type PaperInstanceStatus,
  type PaperInstanceView,
  type PaperPosition,
  type PaperTradeView,
  type UpdatePaperInstanceRequest,
} from '@dachart/shared/paper.js'

import { effectivePropertyViews, type TesterProperties } from '@dachart/shared/tester-properties.js'

import { epochSecondsNow } from '../db/client.js'

import { HttpProblem } from '../http/http-problem.js'

import { type PaperDatabase } from './paper-database.type.js'

import { buildPaperCsv, paperExportFilename } from './paper-export.js'

import { PaperEquityEntity } from './paper-equity-entity.js'

import { PaperEventEntity } from './paper-event-entity.js'

import { PaperFundingEntity } from './paper-funding-entity.js'

import { PaperInstanceEntity } from './paper-instance-entity.js'

import { PaperOrderEntity } from './paper-order-entity.js'

import { PaperTradeEntity } from './paper-trade-entity.js'

import { inspectScript } from './paper-runner.js'

import { type PaperScriptSource } from './paper-script-source.interface.js'

import { type PaperLimits } from './paper-limits.interface.js'

import { type PaperStartMarkProvider } from './paper-start-mark-provider.interface.js'

import { type BookedPosition } from './booked-position.interface.js'

import { type EvaluationBooking } from './evaluation-booking.interface.js'

import { isTerminalOrderState, transitionOrder } from './order-state-machine.js'

import { type OrderState } from './order-state.type.js'

import { type OrderTransitionRecord } from './order-transition.interface.js'

import { type PaperOrderRecord } from './paper-order.interface.js'

import { type PaperOrderStore } from './paper-order-store.interface.js'

import { type RiskClosedResult } from './risk-closed-result.interface.js'

const EVENT_RING_LIMIT = 500

const LIST_CURVE_POINTS = 60

const AGGREGATE_CURVE_POINTS = 200

const DETAIL_CURVE_POINTS = 1000

function capacityProblem(): HttpProblem {
  return new HttpProblem(
    409,
    'Paper Trading At Capacity',
    'Paper trading is at capacity right now. You can create the instance and start it when a slot frees up.',
  )
}

function runningLimitProblem(limit: number): HttpProblem {
  return new HttpProblem(
    409,
    'Running Instance Limit Reached',
    `At most ${limit} paper instances can run at once. Pause or stop a running instance to free a slot.`,
  )
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function groupKeyOf(instance: PaperInstanceEntity): string {
  const hash = createHash('sha256').update(instance.sourceSnapshot).digest('hex')
  return [
    hash,
    instance.source,
    instance.symbolId,
    instance.timeframe,
    instance.inputs,
    instance.properties,
  ].join('|')
}

function quoteCurrencyOf(symbolId: string): string | undefined {
  const slash = symbolId.indexOf('/')
  if (slash < 0) {
    return undefined
  }
  const rest = symbolId.slice(slash + 1)
  const colon = rest.indexOf(':')
  return colon < 0 ? rest : rest.slice(0, colon)
}

function toTradeView(row: PaperTradeEntity): PaperTradeView {
  return {
    id: String(row.id),
    engineTradeId: row.engineTradeId,
    direction: row.direction as 'long' | 'short',
    entryTimeMs: row.entryTimeMs,
    exitTimeMs: row.exitTimeMs,
    entryPrice: row.entryPrice,
    exitPrice: row.exitPrice,
    qty: row.qty,
    pnl: row.pnl,
    feeTotal: row.feeTotal,
    fundingTotal: row.fundingTotal,
  }
}

function toFundingView(row: PaperFundingEntity): PaperFundingView {
  return {
    id: String(row.id),
    settledAtMs: row.settledAtMs,
    rate: row.rate,
    price: row.price,
    amount: row.amount,
  }
}

function toEventView(row: PaperEventEntity): PaperEventView {
  return {
    id: String(row.id),
    type: row.type as PaperEventView['type'],
    detail: parseJson<Record<string, unknown>>(row.detail, {}),
    createdAt: row.createdAt,
  }
}

function toOrderRecord(row: PaperOrderEntity): PaperOrderRecord {
  return {
    id: row.id,
    instanceId: row.instanceId,
    intentId: row.intentId,
    side: row.side as PaperOrderRecord['side'],
    qty: row.qty,
    kind: row.kind as PaperOrderRecord['kind'],
    state: row.state as OrderState,
    filledQty: row.filledQty,
    fillPrice: row.fillPrice,
    filledAtMs: row.filledAtMs,
    history: parseJson<readonly OrderTransitionRecord[]>(row.historyJson, []),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export class PaperService implements PaperOrderStore {
  private readonly _db: PaperDatabase
  private readonly _scripts: PaperScriptSource
  private readonly _limits: PaperLimits
  private readonly _startMark: PaperStartMarkProvider | undefined

  constructor(
    db: PaperDatabase,
    scripts: PaperScriptSource,
    limits: PaperLimits,
    startMark?: PaperStartMarkProvider,
  ) {
    this._db = db
    this._scripts = scripts
    this._limits = limits
    this._startMark = startMark
  }

  async create(
    userId: number,
    input: CreatePaperInstanceRequest,
  ): Promise<Result<PaperInstanceView, HttpProblem>> {
    if (!PAPER_TIMEFRAMES.includes(input.timeframe)) {
      return err(
        new HttpProblem(
          400,
          'Invalid Timeframe',
          `Paper instances run on ${PAPER_TIMEFRAMES.join(', ')} at launch.`,
        ),
      )
    }
    if (!FUNDING_SOURCES.includes(input.source)) {
      return err(
        new HttpProblem(
          422,
          'Source Without Funding',
          `Paper trading needs real funding history, and ${input.source} does not supply it.`,
        ),
      )
    }
    const script = await this._scripts.getScript(userId, Number(input.scriptId))
    if (!script.ok) {
      return script
    }
    const inspection = inspectScript(script.value.source)
    if (!inspection.ok) {
      return err(
        new HttpProblem(500, 'Script Inspection Failed', 'The script could not be compiled.'),
      )
    }
    const firstError = inspection.value.errors[0]
    if (firstError !== undefined) {
      return err(
        new HttpProblem(
          422,
          'Script Did Not Compile',
          `The script fails to compile: ${firstError}`,
        ),
      )
    }
    if (inspection.value.kind !== 'strategy') {
      return err(
        new HttpProblem(
          422,
          'Not A Strategy',
          'Paper instances run strategies. Studies are refused, the same rule as the strategy tester.',
        ),
      )
    }
    const total = await this._instances().count({ where: { userId } })
    if (total >= this._limits.maxInstancesPerUser) {
      return err(
        new HttpProblem(
          409,
          'Instance Limit Reached',
          `At most ${this._limits.maxInstancesPerUser} paper instances per account. Delete a stopped instance to free a slot.`,
        ),
      )
    }
    const properties: TesterProperties = input.properties ?? {}
    const declaredCapital = inspection.value.properties.find(
      (view) => view.key === 'initial_capital',
    )?.current
    const capital =
      properties.initial_capital ?? (typeof declaredCapital === 'number' ? declaredCapital : 10_000)
    const currency = inspection.value.currency ?? quoteCurrencyOf(input.symbolId) ?? 'USD'
    const now = epochSecondsNow()
    const row = await this._instances().save({
      userId,
      name: script.value.name,
      scriptId: Number(input.scriptId),
      sourceSnapshot: script.value.source,
      source: input.source,
      symbolId: input.symbolId,
      timeframe: input.timeframe,
      inputs: JSON.stringify(input.inputs ?? {}),
      properties: JSON.stringify(properties),
      adapterKind: 'paper',
      status: 'stopped',
      capital,
      currency,
      cash: capital,
      positionJson: null,
      strategyPositionJson: null,
      fundingIncomplete: false,
      lastEvaluatedBarMs: null,
      startedBarMs: null,
      warmupBars: this._limits.warmupBars,
      lastError: null,
      lastEvaluatedAt: null,
      createdAt: now,
      startedAt: null,
      stoppedAt: null,
      updatedAt: now,
    })
    if (!row) {
      return err(
        new HttpProblem(500, 'Instance Not Saved', 'The paper instance could not be created.'),
      )
    }
    await this._appendEvent(row.id, 'created', {})
    const view = await this._toView(row)
    return ok(view)
  }

  async list(
    userId: number,
  ): Promise<{ instances: PaperInstanceView[]; aggregates: PaperAggregates }> {
    const rows = await this._instances().find({
      where: { userId },
      order: { createdAt: 'ASC' },
    })
    const instances: PaperInstanceView[] = []
    for (const row of rows) {
      instances.push(await this._toView(row))
    }
    return { instances, aggregates: await this._aggregates(rows) }
  }

  async detail(
    userId: number,
    instanceId: string,
  ): Promise<Result<PaperDetailResponse, HttpProblem>> {
    const row = await this._owned(userId, instanceId)
    if (!row.ok) {
      return row
    }
    const instance = row.value
    const trades = await this._trades().find({
      where: { instanceId },
      order: { entryTimeMs: 'ASC' },
    })
    const funding = await this._funding().find({
      where: { instanceId },
      order: { settledAtMs: 'ASC' },
    })
    const events = await this._events().find({
      where: { instanceId },
      order: { id: 'DESC' },
      take: 100,
    })
    const equityRows = await this._equity().find({
      where: { instanceId },
      order: { barTimeMs: 'DESC' },
      take: DETAIL_CURVE_POINTS,
    })
    const inspection = inspectScript(instance.sourceSnapshot)
    const stored = parseJson<TesterProperties>(instance.properties, {})
    const effective =
      inspection.ok && inspection.value.errors.length === 0
        ? effectivePropertyViews(inspection.value.properties, stored).map((view) => ({
            key: view.key,
            title: view.title,
            current: view.current,
          }))
        : []
    const view = await this._toView(instance)
    return ok({
      instance: view,
      effectiveProperties: effective,
      equity: equityRows
        .map((point) => ({ timeMs: point.barTimeMs, equity: point.equity }))
        .reverse(),
      trades: trades.map(toTradeView),
      funding: funding.map(toFundingView),
      events: events.map(toEventView),
    })
  }

  /** The §7.3 CSV export, built from the same rows the detail view
   * serves, so the file and the screen can never disagree. */
  async exportCsv(
    userId: number,
    instanceId: string,
  ): Promise<Result<{ filename: string; content: string }, HttpProblem>> {
    const detail = await this.detail(userId, instanceId)
    if (!detail.ok) {
      return detail
    }
    const exportedAt = new Date()
    return ok({
      filename: paperExportFilename(detail.value.instance, exportedAt),
      content: buildPaperCsv({
        instance: detail.value.instance,
        effectiveProperties: detail.value.effectiveProperties,
        trades: detail.value.trades,
        funding: detail.value.funding,
        exportedAt,
      }),
    })
  }

  /**
   * Editing an instance that has never started (spec §11 Phase 1.5):
   * inputs and properties are pre-start configuration, so they may
   * still change; once the first start has happened the record's
   * basis is fixed, and a change means a new instance — the same
   * rule that snapshots the script source at creation.
   */
  async update(
    userId: number,
    instanceId: string,
    input: UpdatePaperInstanceRequest,
  ): Promise<Result<PaperInstanceView, HttpProblem>> {
    const owned = await this._owned(userId, instanceId)
    if (!owned.ok) {
      return owned
    }
    const row = owned.value
    if (row.startedAt !== null) {
      return err(
        new HttpProblem(
          409,
          'Instance Already Started',
          'Inputs and properties are fixed once an instance has started. Create a new instance to run with different settings.',
        ),
      )
    }
    if (input.inputs !== undefined) {
      row.inputs = JSON.stringify(input.inputs)
    }
    if (input.properties !== undefined) {
      row.properties = JSON.stringify(input.properties)
      if (typeof input.properties.initial_capital === 'number') {
        // Nothing is booked yet, so the cash basis follows the
        // capital edit exactly.
        row.capital = input.properties.initial_capital
        row.cash = input.properties.initial_capital
      }
    }
    row.updatedAt = epochSecondsNow()
    await this._instances().save(row)
    return ok(await this._toView(row))
  }

  async start(userId: number, instanceId: string): Promise<Result<PaperInstanceView, HttpProblem>> {
    const owned = await this._owned(userId, instanceId)
    if (!owned.ok) {
      return owned
    }
    const row = owned.value
    if (row.status === 'running') {
      return ok(await this._toView(row))
    }
    if (row.status === 'stopping') {
      return err(
        new HttpProblem(
          409,
          'Instance Stopping',
          'This instance is winding down: its open position is being traded to its end, and then it stops for good.',
        ),
      )
    }
    if (row.stoppedAt !== null) {
      return err(
        new HttpProblem(
          409,
          'Instance Stopped',
          'A stopped instance is terminal. Create a new instance to run this strategy again.',
        ),
      )
    }
    const slot = await this._checkRunningSlot(userId)
    if (slot !== undefined) {
      return err(slot)
    }
    const wasPaused = row.status === 'paused'
    const now = epochSecondsNow()
    if (row.startedBarMs === null && this._startMark !== undefined) {
      // First start only: a resume keeps the watermark where the
      // pause left it, and the bars in between replay on resume.
      // When the provider cannot name a closed bar (market data
      // unavailable), the first evaluation falls back to setting
      // the baseline itself, as before.
      const mark = await this._startMark.latestClosedBarMs({
        symbolId: row.symbolId,
        timeframe: row.timeframe,
        source: row.source,
      })
      if (mark !== null) {
        row.startedBarMs = mark
        row.lastEvaluatedBarMs = mark
      }
    }
    row.status = 'running'
    row.startedAt = row.startedAt ?? now
    row.lastError = null
    row.updatedAt = now
    await this._instances().save(row)
    await this._appendEvent(row.id, wasPaused ? 'resumed' : 'started', {})
    return ok(await this._toView(row))
  }

  async pause(userId: number, instanceId: string): Promise<Result<PaperInstanceView, HttpProblem>> {
    const owned = await this._owned(userId, instanceId)
    if (!owned.ok) {
      return owned
    }
    const row = owned.value
    if (row.status !== 'running') {
      return ok(await this._toView(row))
    }
    row.status = 'paused'
    row.updatedAt = epochSecondsNow()
    await this._instances().save(row)
    await this._appendEvent(row.id, 'paused', {})
    return ok(await this._toView(row))
  }

  /**
   * Stop is a wind-down, not a freeze and not a forced close (spec
   * §12.2, Simon's decision): the instance takes no new entries, but
   * an open position is traded to its end by the strategy's own exit
   * rules — the evaluator keeps evaluating a stopping instance with
   * entries suppressed until its closing trade books, and only then
   * does bookEvaluation turn it terminally stopped. A flat instance
   * has nothing to wind down and stops immediately.
   */
  async stop(userId: number, instanceId: string): Promise<Result<PaperInstanceView, HttpProblem>> {
    const owned = await this._owned(userId, instanceId)
    if (!owned.ok) {
      return owned
    }
    const row = owned.value
    if (row.status === 'stopped' || row.status === 'stopping') {
      return ok(await this._toView(row))
    }
    const now = epochSecondsNow()
    const flat = row.positionJson === null
    row.status = flat ? 'stopped' : 'stopping'
    if (flat) {
      row.stoppedAt = now
    }
    row.updatedAt = now
    await this._instances().save(row)
    // A stop sweeps the order journal too: an order left open by an
    // evaluation that died mid-flight is cancelled through the state
    // machine, never just forgotten.
    await this.cancelOpenOrders(row.id)
    await this._appendEvent(row.id, 'stopping', { positionOpen: !flat })
    if (flat) {
      await this._appendEvent(row.id, 'stopped', {})
    }
    return ok(await this._toView(row))
  }

  async remove(userId: number, instanceId: string): Promise<Result<void, HttpProblem>> {
    const owned = await this._owned(userId, instanceId)
    if (!owned.ok) {
      return owned
    }
    await this._db.transaction(async (manager) => {
      await manager.getRepository(PaperTradeEntity).delete({ instanceId })
      await manager.getRepository(PaperOrderEntity).delete({ instanceId })
      await manager.getRepository(PaperFundingEntity).delete({ instanceId })
      await manager.getRepository(PaperEquityEntity).delete({ instanceId })
      await manager.getRepository(PaperEventEntity).delete({ instanceId })
      await manager.getRepository(PaperInstanceEntity).delete({ id: instanceId, userId })
    })
    return ok(undefined)
  }

  /** Instances the evaluator must evaluate: running ones, plus
   * stopping ones — a wind-down only ends when its position's exit
   * has been evaluated and booked. */
  async listRunning(): Promise<PaperInstanceEntity[]> {
    return this._instances().find({
      where: { status: In(['running', 'stopping']) },
      order: { createdAt: 'ASC' },
    })
  }

  /** The distinct timeframes with at least one evaluating instance;
   * the evaluator's scheduler derives its next wake-up from these. */
  async listActiveTimeframes(): Promise<string[]> {
    const rows = await this._instances().find({
      where: { status: In(['running', 'stopping']) },
      select: { timeframe: true },
    })
    return [...new Set(rows.map((row) => row.timeframe))]
  }

  async countRunningGlobal(): Promise<number> {
    return this._instances().count({ where: { status: 'running' } })
  }

  /** The booked truth the evaluator diffs a fresh run against. */
  async bookedState(instanceId: string): Promise<{
    tradeKeys: ReadonlySet<string>
    settledFundingMs: ReadonlySet<number>
    position: BookedPosition | null
    /** Every booked trade's outcome in exit order — the sequence
     * the risk engine's streak lock reads. */
    closedResults: readonly RiskClosedResult[]
    cash: number
  }> {
    const trades = await this._trades().find({
      where: { instanceId },
      select: { entryTimeMs: true, exitTimeMs: true, direction: true, pnl: true },
      order: { exitTimeMs: 'ASC' },
    })
    const funding = await this._funding().find({
      where: { instanceId },
      select: { settledAtMs: true },
    })
    const instance = await this._instances().findOne({ where: { id: instanceId } })
    return {
      tradeKeys: new Set(
        trades.map((trade) => `${trade.entryTimeMs}|${trade.exitTimeMs}|${trade.direction}`),
      ),
      settledFundingMs: new Set(funding.map((row) => row.settledAtMs)),
      position:
        instance?.positionJson === null || instance?.positionJson === undefined
          ? null
          : parseJson<BookedPosition | null>(instance.positionJson, null),
      closedResults: trades.map((trade) => ({
        direction: trade.direction as RiskClosedResult['direction'],
        pnl: trade.pnl,
      })),
      cash: instance?.cash ?? 0,
    }
  }

  // ---- The order journal (PaperOrderStore) -------------------------

  async findOrder(instanceId: string, intentId: string): Promise<PaperOrderRecord | undefined> {
    const row = await this._orders().findOne({ where: { instanceId, intentId } })
    return row === null ? undefined : toOrderRecord(row)
  }

  async saveOrder(order: PaperOrderRecord): Promise<void> {
    const existing = await this._orders().findOne({
      where: { instanceId: order.instanceId, intentId: order.intentId },
    })
    await this._orders().save({
      ...(existing !== null ? { id: existing.id } : {}),
      instanceId: order.instanceId,
      intentId: order.intentId,
      side: order.side,
      qty: order.qty,
      kind: order.kind,
      state: order.state,
      filledQty: order.filledQty,
      fillPrice: order.fillPrice,
      filledAtMs: order.filledAtMs,
      historyJson: JSON.stringify(order.history),
      createdAt: existing?.createdAt ?? order.createdAt,
      updatedAt: order.updatedAt,
    })
  }

  async listOpenOrders(instanceId: string): Promise<readonly PaperOrderRecord[]> {
    const rows = await this._orders().find({ where: { instanceId } })
    return rows.map(toOrderRecord).filter((order) => !isTerminalOrderState(order.state))
  }

  /** Cancel every non-terminal order of the instance through the
   * state machine; returns how many were cancelled. */
  async cancelOpenOrders(instanceId: string): Promise<number> {
    const open = await this.listOpenOrders(instanceId)
    let cancelled = 0
    for (const order of open) {
      const next = transitionOrder(order.state, 'cancel')
      if (!next.ok) {
        continue
      }
      await this.saveOrder({
        ...order,
        state: next.value,
        history: [...order.history, { state: next.value, event: 'cancel', atMs: Date.now() }],
        updatedAt: epochSecondsNow(),
      })
      cancelled += 1
    }
    return cancelled
  }

  /** Append a lifecycle event outside an evaluation booking (the
   * reconciliation's divergences land here). */
  async noteEvent(
    instanceId: string,
    type: PaperEventView['type'],
    detail: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    await this._appendEvent(instanceId, type, detail)
  }

  /**
   * One evaluation's accounting, committed atomically with the
   * watermark advance: a crash before commit re-evaluates the same
   * bars, and the deterministic intent ids make the re-delivery a
   * no-op rather than a duplicate booking.
   */
  async bookEvaluation(instanceId: string, booking: EvaluationBooking): Promise<void> {
    const now = epochSecondsNow()
    await this._db.transaction(async (manager) => {
      const trades = manager.getRepository(PaperTradeEntity)
      for (const trade of booking.trades) {
        await trades
          .createQueryBuilder()
          .insert()
          .into(PaperTradeEntity)
          .values({
            instanceId,
            engineTradeId: trade.engineTradeId,
            intentId: trade.intentId,
            direction: trade.direction,
            entryTimeMs: trade.entryTimeMs,
            exitTimeMs: trade.exitTimeMs,
            entryPrice: trade.entryPrice,
            exitPrice: trade.exitPrice,
            qty: trade.qty,
            pnl: trade.pnl,
            feeTotal: null,
            fundingTotal: null,
            createdAt: now,
          })
          .orIgnore()
          .execute()
      }
      const funding = manager.getRepository(PaperFundingEntity)
      for (const line of booking.funding) {
        await funding
          .createQueryBuilder()
          .insert()
          .into(PaperFundingEntity)
          .values({
            instanceId,
            tradeId: null,
            settledAtMs: line.settledAtMs,
            rate: line.rate,
            price: line.price,
            amount: line.amount,
            createdAt: now,
          })
          .orIgnore()
          .execute()
      }
      await this._settleFundingLinks(manager, instanceId)
      const cash = await this._cashFromLedger(manager, instanceId)
      const openPnl =
        booking.position === null
          ? 0
          : (booking.markPrice - booking.position.avgPrice) *
            booking.position.qty *
            (booking.position.direction === 'long' ? 1 : -1)
      const instances = manager.getRepository(PaperInstanceEntity)
      const current = await instances.findOne({ where: { id: instanceId } })
      if (current === null) {
        return
      }
      await manager
        .getRepository(PaperEquityEntity)
        .createQueryBuilder()
        .insert()
        .into(PaperEquityEntity)
        .values({
          instanceId,
          barTimeMs: booking.watermarkMs,
          equity: cash + openPnl,
          cash,
          openPnl,
        })
        .orUpdate(['equity', 'cash', 'open_pnl'], ['fk_paper_instance_id', 'bar_time_ms'])
        .execute()
      current.cash = cash
      current.positionJson = booking.position === null ? null : JSON.stringify(booking.position)
      current.strategyPositionJson =
        booking.strategyPosition === null ? null : JSON.stringify(booking.strategyPosition)
      current.fundingIncomplete = current.fundingIncomplete || booking.fundingIncomplete
      current.lastEvaluatedBarMs = booking.watermarkMs
      if (booking.startedBarMs !== undefined) {
        current.startedBarMs = booking.startedBarMs
      }
      current.lastError = null
      current.lastEvaluatedAt = now
      current.updatedAt = now
      // A wind-down completes in the same transaction that books the
      // position's closing trade: flat after this evaluation means
      // the strategy has traded the position to its end.
      const woundDown = current.status === 'stopping' && booking.position === null
      if (woundDown) {
        current.status = 'stopped'
        current.stoppedAt = now
      }
      await instances.save(current)
      for (const event of booking.events) {
        await this._appendEventWith(manager, instanceId, event.type, event.detail)
      }
      if (woundDown) {
        await this._appendEventWith(manager, instanceId, 'stopped', {})
      }
    })
  }

  /** Sets lastError and logs an error event — once per distinct
   * message, so a stalled script does not flood its own log. */
  async recordEvaluationError(instanceId: string, message: string): Promise<void> {
    const row = await this._instances().findOne({ where: { id: instanceId } })
    if (row === null || row.lastError === message) {
      if (row !== null) {
        row.lastEvaluatedAt = epochSecondsNow()
        await this._instances().save(row)
      }
      return
    }
    row.lastError = message
    row.lastEvaluatedAt = epochSecondsNow()
    row.updatedAt = epochSecondsNow()
    await this._instances().save(row)
    await this._appendEvent(instanceId, 'error', { message })
  }

  private async _settleFundingLinks(manager: EntityManager, instanceId: string): Promise<void> {
    const trades = await manager
      .getRepository(PaperTradeEntity)
      .find({ where: { instanceId }, order: { entryTimeMs: 'ASC' } })
    const funding = manager.getRepository(PaperFundingEntity)
    for (const trade of trades) {
      const lines = await funding.find({ where: { instanceId, tradeId: IsNull() } })
      let total = 0
      let touched = false
      let incomplete = false
      for (const line of lines) {
        if (line.settledAtMs > trade.entryTimeMs && line.settledAtMs <= trade.exitTimeMs) {
          line.tradeId = trade.id
          await funding.save(line)
          touched = true
          if (line.amount === null) {
            incomplete = true
          } else {
            total += line.amount
          }
        }
      }
      if (touched) {
        trade.fundingTotal = incomplete ? null : total
        await manager.getRepository(PaperTradeEntity).save(trade)
      }
    }
  }

  private async _cashFromLedger(manager: EntityManager, instanceId: string): Promise<number> {
    const instance = await manager
      .getRepository(PaperInstanceEntity)
      .findOne({ where: { id: instanceId } })
    if (instance === null) {
      return 0
    }
    const trades = await manager
      .getRepository(PaperTradeEntity)
      .find({ where: { instanceId }, select: { pnl: true } })
    const funding = await manager
      .getRepository(PaperFundingEntity)
      .find({ where: { instanceId }, select: { amount: true } })
    let cash = instance.capital
    for (const trade of trades) {
      cash += trade.pnl
    }
    for (const line of funding) {
      cash += line.amount ?? 0
    }
    return cash
  }

  private async _checkRunningSlot(userId: number): Promise<HttpProblem | undefined> {
    // Only "running" counts against the caps: a stopping instance
    // takes no new entries, so its slot frees at the stop request,
    // not when its last position finishes trading out.
    const mine = await this._instances().count({ where: { userId, status: 'running' } })
    if (mine >= this._limits.maxRunningPerUser) {
      return runningLimitProblem(this._limits.maxRunningPerUser)
    }
    const global = await this.countRunningGlobal()
    if (global >= this._limits.maxRunningGlobal) {
      return capacityProblem()
    }
    return undefined
  }

  private async _owned(
    userId: number,
    instanceId: string,
  ): Promise<Result<PaperInstanceEntity, HttpProblem>> {
    const row = await this._instances().findOne({ where: { id: instanceId, userId } })
    if (row === null) {
      return err(
        new HttpProblem(404, 'Paper Instance Not Found', 'No paper instance with this id exists.'),
      )
    }
    return ok(row)
  }

  private async _toView(row: PaperInstanceEntity): Promise<PaperInstanceView> {
    const curve = await this._equity().find({
      where: { instanceId: row.id },
      order: { barTimeMs: 'DESC' },
      take: LIST_CURVE_POINTS,
    })
    const latest = curve[0]
    const equity = latest?.equity ?? row.capital
    const tradeCount = await this._trades().count({ where: { instanceId: row.id } })
    const fundingRows = await this._funding().find({
      where: { instanceId: row.id },
      select: { amount: true },
    })
    const fundingTotal = row.fundingIncomplete
      ? null
      : fundingRows.reduce<number>((sum, line) => sum + (line.amount ?? 0), 0)
    const step = timeframeMs(row.timeframe) ?? 0
    const now = Date.now()
    const expectedLatest = step > 0 ? Math.floor(now / step) * step - step : 0
    const behind =
      (row.status === 'running' || row.status === 'stopping') &&
      row.lastEvaluatedBarMs !== null &&
      expectedLatest - row.lastEvaluatedBarMs > step
    const position =
      row.positionJson === null ? null : parseJson<BookedPosition | null>(row.positionJson, null)
    return {
      id: row.id,
      name: row.name,
      scriptId: String(row.scriptId),
      scriptName: row.name,
      symbolId: row.symbolId,
      source: row.source,
      timeframe: row.timeframe,
      // A running instance whose last evaluation failed reads as
      // error: the status names what the user must act on, and the
      // evaluator keeps retrying underneath either way. A stopping
      // instance keeps reading as stopping even with an error on it:
      // the wind-down is the state that matters, and the error text
      // is shown beside it.
      status:
        row.status === 'running' && row.lastError !== null
          ? 'error'
          : (row.status as PaperInstanceStatus),
      capital: row.capital,
      currency: row.currency,
      cash: row.cash,
      equity,
      netPnl: equity - row.capital,
      tradeCount,
      fundingTotal,
      fundingIncomplete: row.fundingIncomplete,
      position:
        position === null
          ? null
          : {
              direction: position.direction,
              qty: position.qty,
              avgPrice: position.avgPrice,
              entryTimeMs: position.entryTimeMs,
              entryBarMs: position.entryBarMs,
            },
      strategyPosition:
        row.strategyPositionJson === null
          ? null
          : parseJson<PaperPosition | null>(row.strategyPositionJson, null),
      lastEvaluatedBarMs: row.lastEvaluatedBarMs,
      lastEvaluatedAt: row.lastEvaluatedAt,
      behind,
      createdAt: row.createdAt,
      startedAt: row.startedAt,
      stoppedAt: row.stoppedAt,
      lastError: row.lastError,
      equityCurve: curve
        .map((point) => ({ timeMs: point.barTimeMs, equity: point.equity }))
        .reverse(),
    }
  }

  private async _aggregates(rows: readonly PaperInstanceEntity[]): Promise<PaperAggregates> {
    let totalEquity = 0
    let totalCapital = 0
    let runningCount = 0
    const seriesByInstance: Array<{
      capital: number
      points: Array<{ timeMs: number; equity: number }>
    }> = []
    for (const row of rows) {
      totalCapital += row.capital
      if (row.status === 'running' || row.status === 'stopping') {
        runningCount += 1
      }
      const points = await this._equity().find({
        where: { instanceId: row.id },
        order: { barTimeMs: 'DESC' },
        take: AGGREGATE_CURVE_POINTS,
      })
      const ordered = points
        .map((point) => ({ timeMs: point.barTimeMs, equity: point.equity }))
        .reverse()
      totalEquity += ordered[ordered.length - 1]?.equity ?? row.capital
      seriesByInstance.push({ capital: row.capital, points: ordered })
    }
    const times = new Set<number>()
    for (const series of seriesByInstance) {
      for (const point of series.points) {
        times.add(point.timeMs)
      }
    }
    const equityCurve = [...times]
      .sort((a, b) => a - b)
      .map((timeMs) => {
        let equity = 0
        for (const series of seriesByInstance) {
          let value = series.capital
          for (const point of series.points) {
            if (point.timeMs <= timeMs) {
              value = point.equity
            } else {
              break
            }
          }
          equity += value
        }
        return { timeMs, equity }
      })
    return {
      totalEquity,
      totalCapital,
      netPnl: totalEquity - totalCapital,
      runningCount,
      instanceCount: rows.length,
      equityCurve,
    }
  }

  private async _appendEvent(
    instanceId: string,
    type: PaperEventView['type'],
    detail: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    await this._db.transaction(async (manager) => {
      await this._appendEventWith(manager, instanceId, type, detail)
    })
  }

  private async _appendEventWith(
    manager: EntityManager,
    instanceId: string,
    type: PaperEventView['type'],
    detail: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    const events = manager.getRepository(PaperEventEntity)
    await events.save({
      instanceId,
      type,
      detail: JSON.stringify(detail),
      createdAt: epochSecondsNow(),
    })
    const count = await events.count({ where: { instanceId } })
    if (count > EVENT_RING_LIMIT) {
      const stale = await events.find({
        where: { instanceId },
        order: { id: 'ASC' },
        take: count - EVENT_RING_LIMIT,
        select: { id: true },
      })
      await events.delete(stale.map((row) => row.id))
    }
  }

  private _instances(): Repository<PaperInstanceEntity> {
    return this._db.getRepository(PaperInstanceEntity)
  }

  private _trades(): Repository<PaperTradeEntity> {
    return this._db.getRepository(PaperTradeEntity)
  }

  private _funding(): Repository<PaperFundingEntity> {
    return this._db.getRepository(PaperFundingEntity)
  }

  private _equity(): Repository<PaperEquityEntity> {
    return this._db.getRepository(PaperEquityEntity)
  }

  private _events(): Repository<PaperEventEntity> {
    return this._db.getRepository(PaperEventEntity)
  }

  private _orders(): Repository<PaperOrderEntity> {
    return this._db.getRepository(PaperOrderEntity)
  }
}
