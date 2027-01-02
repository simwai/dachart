import { describe, expect, it } from 'vitest'

import { err, ok, type Result } from 'super-result'

import type {
  ExecutionAdapter,
  Fill,
  OrderIntent,
} from '../apps/server/src/paper/execution-adapter.interface.js'
import { PaperExecutionEngine } from '../apps/server/src/paper/paper-execution-engine.js'
import type { ReconcileExpectation } from '../apps/server/src/paper/reconcile-expectation.interface.js'
import type { PaperOrderRecord } from '../apps/server/src/paper/paper-order.interface.js'
import type { PaperOrderStore } from '../apps/server/src/paper/paper-order-store.interface.js'

class MemoryOrderStore implements PaperOrderStore {
  readonly orders = new Map<string, PaperOrderRecord>()

  async findOrder(instanceId: string, intentId: string): Promise<PaperOrderRecord | undefined> {
    return this.orders.get(`${instanceId}|${intentId}`)
  }

  async saveOrder(order: PaperOrderRecord): Promise<void> {
    this.orders.set(`${order.instanceId}|${order.intentId}`, order)
  }

  async listOpenOrders(instanceId: string): Promise<readonly PaperOrderRecord[]> {
    const { isTerminalOrderState } = await import('../apps/server/src/paper/order-state-machine.js')
    return [...this.orders.values()].filter(
      (order) => order.instanceId === instanceId && !isTerminalOrderState(order.state),
    )
  }
}

class FakeAdapter implements ExecutionAdapter {
  readonly kind = 'paper' as const
  executeCalls = 0
  haltCalls = 0
  positionQty = 0
  positionAvgPrice = 0
  cash = 10_000
  failWith: string | null = null

  async prepare(): Promise<Result<void, Error>> {
    return ok(undefined)
  }

  async execute(intents: readonly OrderIntent[]): Promise<Result<readonly Fill[], Error>> {
    this.executeCalls += 1
    if (this.failWith !== null) {
      return err(new Error(this.failWith))
    }
    return ok(
      intents.map((intent) => ({
        intentId: intent.intentId,
        filledAtMs: intent.fillTimeMs,
        price: intent.engineRefPrice,
        qty: intent.qty,
        fee: 0,
      })),
    )
  }

  async position(): Promise<Result<{ qty: number; avgPrice: number }, Error>> {
    return ok({ qty: this.positionQty, avgPrice: this.positionAvgPrice })
  }

  async balance(): Promise<Result<{ cash: number; currency: string }, Error>> {
    return ok({ cash: this.cash, currency: 'USD' })
  }

  async halt(): Promise<Result<void, Error>> {
    this.haltCalls += 1
    return ok(undefined)
  }
}

function intent(intentId: string, partial: Partial<OrderIntent> = {}): OrderIntent {
  return {
    instanceId: 'inst-1',
    intentId,
    side: 'buy',
    qty: 1,
    kind: 'entry',
    reasonBarTimeMs: 1_000,
    fillTimeMs: 2_000,
    engineRefPrice: 100,
    engineTradeId: 'trade-1',
    ...partial,
  }
}

describe('PaperExecutionEngine — order journal and state machine', () => {
  it('journals every order through created, submitted, accepted, filled', async () => {
    const store = new MemoryOrderStore()
    const engine = new PaperExecutionEngine(new FakeAdapter(), store)
    const result = await engine.execute([intent('i-1'), intent('i-2', { kind: 'exit' })])
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toHaveLength(2)
      expect(result.value[0]?.price).toBe(100)
    }
    const order = await store.findOrder('inst-1', 'i-1')
    expect(order?.state).toBe('filled')
    expect(order?.filledQty).toBe(1)
    expect(order?.fillPrice).toBe(100)
    expect(order?.history.map((entry) => entry.state)).toEqual([
      'created',
      'submitted',
      'accepted',
      'filled',
    ])
    expect(order?.history.map((entry) => entry.event)).toEqual([
      'create',
      'submit',
      'accept',
      'fill',
    ])
  })

  it('is idempotent: a re-delivered intent returns the original fill and never re-executes', async () => {
    const store = new MemoryOrderStore()
    const adapter = new FakeAdapter()
    const engine = new PaperExecutionEngine(adapter, store)
    const first = await engine.execute([intent('i-1')])
    const second = await engine.execute([intent('i-1')])
    expect(first.ok && second.ok).toBe(true)
    if (first.ok && second.ok) {
      expect(second.value).toEqual(first.value)
    }
    expect(adapter.executeCalls).toBe(1)
    const order = await store.findOrder('inst-1', 'i-1')
    expect(order?.history).toHaveLength(4)
  })

  it('leaves the journal at submitted when the adapter fails, and a retry resumes it', async () => {
    const store = new MemoryOrderStore()
    const adapter = new FakeAdapter()
    adapter.failWith = 'venue down'
    const engine = new PaperExecutionEngine(adapter, store)
    const failed = await engine.execute([intent('i-1')])
    expect(failed.ok).toBe(false)
    const stuck = await store.findOrder('inst-1', 'i-1')
    expect(stuck?.state).toBe('submitted')
    adapter.failWith = null
    const retried = await engine.execute([intent('i-1')])
    expect(retried.ok).toBe(true)
    const done = await store.findOrder('inst-1', 'i-1')
    expect(done?.state).toBe('filled')
    expect(done?.history.map((entry) => entry.state)).toEqual([
      'created',
      'submitted',
      'accepted',
      'filled',
    ])
  })

  it('halt cancels the open orders through the state machine', async () => {
    const store = new MemoryOrderStore()
    const adapter = new FakeAdapter()
    const engine = new PaperExecutionEngine(adapter, store)
    await store.saveOrder({
      instanceId: 'inst-1',
      intentId: 'i-open',
      side: 'buy',
      qty: 1,
      kind: 'entry',
      state: 'submitted',
      filledQty: 0,
      fillPrice: null,
      filledAtMs: null,
      history: [
        { state: 'created', event: 'create', atMs: 1 },
        { state: 'submitted', event: 'submit', atMs: 2 },
      ],
      createdAt: '2027-01-02T00:00:00.000Z',
      updatedAt: '2027-01-02T00:00:00.000Z',
    })
    const halted = await engine.halt('inst-1')
    expect(halted.ok).toBe(true)
    if (halted.ok) {
      expect(halted.value).toBe(1)
    }
    expect(adapter.haltCalls).toBe(1)
    const order = await store.findOrder('inst-1', 'i-open')
    expect(order?.state).toBe('cancelled')
    expect(order?.history.at(-1)?.event).toBe('cancel')
  })
})

describe('PaperExecutionEngine — reconciliation', () => {
  const expectation: ReconcileExpectation = { signedQty: 2, avgPrice: 100, cash: 9_500 }

  it('reports agreement as an empty divergence list', async () => {
    const adapter = new FakeAdapter()
    adapter.positionQty = 2
    adapter.positionAvgPrice = 100
    adapter.cash = 9_500
    const engine = new PaperExecutionEngine(adapter, new MemoryOrderStore())
    const result = await engine.reconcile(expectation)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toEqual([])
    }
  })

  it('names every divergence with both readings instead of absorbing it', async () => {
    const adapter = new FakeAdapter()
    adapter.positionQty = -1
    adapter.positionAvgPrice = 99
    adapter.cash = 9_400
    const engine = new PaperExecutionEngine(adapter, new MemoryOrderStore())
    const result = await engine.reconcile(expectation)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value).toHaveLength(3)
      expect(result.value.join(' ')).toContain('position qty')
      expect(result.value.join(' ')).toContain('average price')
      expect(result.value.join(' ')).toContain('cash')
    }
  })
})
