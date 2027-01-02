import { err, ok, type Result } from 'super-result'

import { epochSecondsNow } from '../db/client.js'

import { type ExecutionAdapter } from './execution-adapter.interface.js'
import { type Fill } from './fill.interface.js'
import { type OrderIntent } from './order-intent.interface.js'
import { isTerminalOrderState, transitionOrder } from './order-state-machine.js'
import { type OrderState } from './order-state.type.js'
import { type PaperOrderRecord } from './paper-order.interface.js'
import { type PaperOrderStore } from './paper-order-store.interface.js'
import { type ReconcileExpectation } from './reconcile-expectation.interface.js'

const EPSILON = 1e-9

function sameNumber(a: number, b: number): boolean {
  return Math.abs(a - b) <= EPSILON * Math.max(1, Math.abs(a), Math.abs(b))
}

/**
 * The execution engine: the only component that turns approved
 * intents into orders and talks to the venue adapter. Every order is
 * journaled (created, then submitted) BEFORE the adapter is asked to
 * execute it, transitions move only through the state machine, and a
 * re-delivered intent finds its existing order and returns its
 * original fill — the crash-recovery story is the journal plus this
 * idempotency, not a two-phase commit.
 *
 * For paper, the venue confirms immediately and fills atomically at
 * the bar open; the engine still walks the order through accepted
 * into filled on the venue's reported fill, so the journal of a
 * paper order and a live order have the same shape.
 */
export class PaperExecutionEngine {
  private readonly _adapter: ExecutionAdapter
  private readonly _orders: PaperOrderStore

  constructor(adapter: ExecutionAdapter, orders: PaperOrderStore) {
    this._adapter = adapter
    this._orders = orders
  }

  async execute(intents: readonly OrderIntent[]): Promise<Result<readonly Fill[], Error>> {
    const fillsByIntent = new Map<string, Fill>()
    const pending: { intent: OrderIntent; order: PaperOrderRecord }[] = []
    for (const intent of intents) {
      const existing = await this._orders.findOrder(intent.instanceId, intent.intentId)
      if (existing !== undefined && existing.state === 'filled') {
        // Idempotent re-delivery: the original fill stands, and the
        // adapter is never asked twice for the same intent.
        fillsByIntent.set(intent.intentId, {
          intentId: intent.intentId,
          filledAtMs: existing.filledAtMs ?? intent.fillTimeMs,
          price: existing.fillPrice ?? intent.engineRefPrice,
          qty: existing.filledQty,
          fee: 0,
        })
        continue
      }
      let order: PaperOrderRecord
      if (existing !== undefined) {
        order = existing
      } else {
        const journaled = await this._journalNewOrder(intent)
        if (!journaled.ok) {
          return journaled
        }
        order = journaled.value
      }
      // Resume, never rewind: an order a failed evaluation left at
      // submitted (or beyond) keeps its state and is simply asked
      // again; only a freshly created order is submitted now.
      if (order.state === 'created') {
        const submitted = await this._advance(order, 'submit', intent.fillTimeMs)
        if (!submitted.ok) {
          return submitted
        }
        order = submitted.value
      }
      pending.push({ intent, order })
    }
    if (pending.length > 0) {
      const executed = await this._adapter.execute(pending.map((entry) => entry.intent))
      if (!executed.ok) {
        return executed
      }
      for (const fill of executed.value) {
        const entry = pending.find((candidate) => candidate.intent.intentId === fill.intentId)
        if (entry === undefined) {
          continue
        }
        let current = entry.order
        if (current.state === 'submitted') {
          const accepted = await this._advance(current, 'accept', fill.filledAtMs)
          if (!accepted.ok) {
            return accepted
          }
          current = accepted.value
        }
        const filled = await this._advance(current, 'fill', fill.filledAtMs, fill)
        if (!filled.ok) {
          return filled
        }
        fillsByIntent.set(fill.intentId, fill)
      }
    }
    const fills: Fill[] = []
    for (const intent of intents) {
      const fill = fillsByIntent.get(intent.intentId)
      if (fill !== undefined) {
        fills.push(fill)
      }
    }
    return ok(fills)
  }

  /** Cancel every order of the instance that has not reached a
   * terminal state. Paper orders settle inside `execute`, so an open
   * order here means an evaluation died between journaling and
   * filling; cancelling it is the sweep that keeps the journal
   * honest. For a live venue this is where resting orders are
   * cancelled on halt — the terminal state counts with the venue's
   * confirmation, which the live client reports through the same
   * transition. */
  async halt(instanceId: string): Promise<Result<number, Error>> {
    // The venue side halts first (decision C1: entries stop; for a
    // live venue this is where resting orders are pulled), then the
    // journal sweep cancels whatever the venue left non-terminal.
    const halted = await this._adapter.halt(`instance ${instanceId} halted`)
    if (!halted.ok) {
      return halted
    }
    const open = await this._orders.listOpenOrders(instanceId)
    let cancelled = 0
    for (const order of open) {
      const result = await this._advance(order, 'cancel', Date.now())
      if (!result.ok) {
        return result
      }
      cancelled += 1
    }
    return ok(cancelled)
  }

  /**
   * Compare the adapter's own view against the ledger's booked
   * expectation and name every divergence. An empty result is
   * agreement. The caller decides what a divergence means (the
   * evaluator logs it as a `reconciled` event); the engine only
   * reports, because for a live venue the repair reads the venue's
   * history, and that policy belongs to the caller of the seam.
   */
  async reconcile(expectation: ReconcileExpectation): Promise<Result<readonly string[], Error>> {
    const position = await this._adapter.position()
    if (!position.ok) {
      return position
    }
    const balance = await this._adapter.balance()
    if (!balance.ok) {
      return balance
    }
    const divergences: string[] = []
    if (!sameNumber(position.value.qty, expectation.signedQty)) {
      divergences.push(
        `position qty: venue view ${position.value.qty}, ledger ${expectation.signedQty}`,
      )
    }
    if (expectation.signedQty !== 0 && !sameNumber(position.value.avgPrice, expectation.avgPrice)) {
      divergences.push(
        `position average price: venue view ${position.value.avgPrice}, ledger ${expectation.avgPrice}`,
      )
    }
    if (!sameNumber(balance.value.cash, expectation.cash)) {
      divergences.push(`cash: venue view ${balance.value.cash}, ledger ${expectation.cash}`)
    }
    return ok(divergences)
  }

  private async _journalNewOrder(intent: OrderIntent): Promise<Result<PaperOrderRecord, Error>> {
    const now = epochSecondsNow()
    const order: PaperOrderRecord = {
      instanceId: intent.instanceId,
      intentId: intent.intentId,
      side: intent.side,
      qty: intent.qty,
      kind: intent.kind,
      state: 'created',
      filledQty: 0,
      fillPrice: null,
      filledAtMs: null,
      history: [{ state: 'created', event: 'create', atMs: intent.fillTimeMs }],
      createdAt: now,
      updatedAt: now,
    }
    await this._orders.saveOrder(order)
    return ok(order)
  }

  private async _advance(
    order: PaperOrderRecord,
    event: 'submit' | 'accept' | 'fill' | 'cancel',
    atMs: number,
    fill?: Fill,
  ): Promise<Result<PaperOrderRecord, Error>> {
    if (isTerminalOrderState(order.state)) {
      return err(new Error(`Order ${order.intentId} is already ${order.state}.`))
    }
    const next = transitionOrder(order.state, event)
    if (!next.ok) {
      return next
    }
    const state: OrderState = next.value
    const advanced: PaperOrderRecord = {
      ...order,
      state,
      // A fill may only grow the filled quantity, never shrink it:
      // a late venue report with a smaller total is discarded.
      filledQty:
        fill !== undefined
          ? Math.max(order.filledQty, Math.min(fill.qty, order.qty))
          : order.filledQty,
      fillPrice: fill !== undefined ? fill.price : order.fillPrice,
      filledAtMs: fill !== undefined ? fill.filledAtMs : order.filledAtMs,
      history: [...order.history, { state, event, atMs }],
      updatedAt: epochSecondsNow(),
    }
    await this._orders.saveOrder(advanced)
    return ok(advanced)
  }
}
