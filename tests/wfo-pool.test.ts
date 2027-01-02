import { describe, expect, it, vi } from 'vitest'
import { isReactive, reactive } from 'vue'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import {
  plainWfoRequest,
  resetSharedWfoPool,
  sharedWfoPool,
  WfoPool,
} from '../apps/web/src/pine/wfo-pool.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'

function requestWithReactiveCandles(): PineRunRequest {
  const candles = reactive([
    { time: 1_700_000_000_000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 },
    { time: 1_700_086_400_000, open: 1.5, high: 2.5, low: 1, close: 2, volume: 12 },
  ])
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    source: '//@version=5\nstrategy("x")',
    symbol: 'AAPL',
    timeframe: 'D',
    candles,
    inputs: reactive({ length: 14 }),
    properties: reactive({ initial_capital: 10_000 }),
    lean: true,
  }
}

describe('plainWfoRequest', () => {
  it('strips reactivity so a worker postMessage can clone the request', () => {
    // Regression: the tester hands the pool candles that live in
    // store state, so every candle arrives as a Vue proxy and the
    // worker post threw DataCloneError — the run died inside the
    // click handler before any run state existed.
    const request = requestWithReactiveCandles()
    expect(isReactive(request.candles[0])).toBe(true)

    const plain = plainWfoRequest(request)

    expect(isReactive(plain.candles[0])).toBe(false)
    expect(isReactive(plain.inputs)).toBe(false)
    expect(isReactive(plain.properties)).toBe(false)
    expect(structuredClone(plain)).toEqual(plain)
    expect(plain.candles).toEqual(request.candles)
    expect(plain.candles[0]).not.toBe(request.candles[0])
    expect(plain.inputs).toEqual({ length: 14 })
    expect(plain.properties).toEqual({ initial_capital: 10_000 })
    expect(plain.lean).toBe(true)
  })

  it('leaves an absent properties record absent', () => {
    const request = requestWithReactiveCandles()
    const withoutProperties = { ...request }
    delete withoutProperties.properties
    const plain = plainWfoRequest(withoutProperties)
    expect('properties' in plain).toBe(false)
  })
})

/** A worker that never answers: every run handed to it stays in
 * flight until the pool itself settles it. */
class SilentWorker {
  static instances: SilentWorker[] = []

  terminated = false

  constructor() {
    SilentWorker.instances.push(this)
  }

  addEventListener(): void {}

  postMessage(): void {}

  terminate(): void {
    this.terminated = true
  }
}

describe('WfoPool termination', () => {
  it('a run handed over after terminate fails instead of queueing forever', async () => {
    // Regression (2026-12-31): cancelRun terminates the pool, but
    // the single-window runner issues its winner re-run AFTER the
    // search loop — at the finish boundary that run landed in a
    // pool whose workers were already gone, its promise never
    // settled, and the panel's settle (registry release, applied
    // note) never ran: the instance stayed locked until a reload.
    vi.stubGlobal('Worker', SilentWorker)
    try {
      const pool = new WfoPool(1)
      const request = plainWfoRequest(requestWithReactiveCandles())
      const inFlight = pool.run(request)
      pool.terminate()
      // The in-flight run fails on terminate, as before.
      const inFlightResult = await inFlight
      expect(inFlightResult.ok).toBe(false)
      // A run handed over after terminate must fail the same way,
      // not queue behind workers that no longer exist.
      const late = pool.run(request)
      const outcome = await Promise.race([
        late.then((result) => ({ settled: true as const, result })),
        new Promise<{ settled: false }>((resolve) =>
          setTimeout(() => {
            resolve({ settled: false })
          }, 250),
        ),
      ])
      expect(outcome.settled).toBe(true)
      if (outcome.settled) {
        expect(outcome.result.ok).toBe(false)
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

/** A worker the test drives by hand: it records every run the
 * pool posts and answers only when the test says so, which is
 * what lets a test hold one run in flight while it cancels. */
class ManualWorker {
  static instances: ManualWorker[] = []

  terminated = false

  readonly posted: Array<{ kind: string; id: number }> = []

  private readonly _listeners = new Map<string, Array<(event: { data: unknown }) => void>>()

  constructor() {
    ManualWorker.instances.push(this)
  }

  addEventListener(type: string, listener: (event: { data: unknown }) => void): void {
    const list = this._listeners.get(type) ?? []
    list.push(listener)
    this._listeners.set(type, list)
  }

  postMessage(message: { kind: string; id: number }): void {
    this.posted.push(message)
  }

  terminate(): void {
    this.terminated = true
  }

  answer(id: number, result: PineRunResult): void {
    for (const listener of this._listeners.get('message') ?? []) {
      listener({ data: { kind: 'result', id, result } })
    }
  }
}

function bareResult(): PineRunResult {
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    meta: undefined,
    inputs: [],
    properties: [],
    series: [],
    fills: [],
    drawings: [],
    drawingsTotal: 0,
    drawingsCapped: false,
    tables: [],
    trades: [],
    openPosition: undefined,
    summary: undefined,
    equity: [],
    errors: [],
    warnings: [],
    logs: [],
    logsTotal: 0,
    logsCapped: false,
    barsProcessed: 0,
    elapsedMs: 0,
  }
}

describe('WfoPool scopes on the shared pool', () => {
  it('cancelling one scope stops only its own runs; another scope completes on the same worker', async () => {
    // Regression (2027-01-02): a job used to stop by terminating
    // its own private pool, which was only safe because the pool
    // was private. On the shared pool the stop must be scoped —
    // a cancel that killed the worker would take the other job's
    // in-flight runs down with it.
    vi.stubGlobal('Worker', ManualWorker)
    ManualWorker.instances = []
    try {
      const pool = new WfoPool(1)
      const worker = ManualWorker.instances[0] as ManualWorker
      const request = plainWfoRequest(requestWithReactiveCandles())
      const scopeA = pool.scoped('job-a')
      const scopeB = pool.scoped('job-b')

      const aInFlight = scopeA.run(request)
      const aQueued = scopeA.run(request)
      const bQueued = scopeB.run(request)
      expect(worker.posted).toHaveLength(1)

      scopeA.cancel()

      // The cancelled scope's queued run fails at once, with the
      // stopped verdict a terminated pool used to give.
      const aQueuedResult = await aQueued
      expect(aQueuedResult.ok).toBe(false)
      if (!aQueuedResult.ok) {
        expect(aQueuedResult.error.message).toBe('The walk-forward pool was stopped.')
      }
      expect(worker.terminated).toBe(false)

      // The in-flight run of the cancelled scope lands discarded:
      // its result is dropped for the stopped verdict, and the
      // worker moves on to the other scope's queued run.
      worker.answer(worker.posted[0]?.id as number, bareResult())
      const aInFlightResult = await aInFlight
      expect(aInFlightResult.ok).toBe(false)
      expect(worker.posted).toHaveLength(2)
      expect(worker.terminated).toBe(false)

      // The other scope's run completes normally on the same worker.
      worker.answer(worker.posted[1]?.id as number, bareResult())
      const bResult = await bQueued
      expect(bResult.ok).toBe(true)

      // A late run on the cancelled scope fails at the door and
      // is never posted.
      const late = await scopeA.run(request)
      expect(late.ok).toBe(false)
      expect(worker.posted).toHaveLength(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('the shared pool is one bounded instance, created once for every scope', () => {
    // Regression (2027-01-02): every job spawned a device-sized
    // pool of its own, so two concurrent jobs oversubscribed the
    // device and each job repaid worker startup. The shared pool
    // is created once; scopes add no workers.
    vi.stubGlobal('Worker', ManualWorker)
    vi.stubGlobal('navigator', { hardwareConcurrency: 4 })
    ManualWorker.instances = []
    try {
      const first = sharedWfoPool()
      const workersAfterFirst = ManualWorker.instances.length
      expect(workersAfterFirst).toBeGreaterThan(0)
      expect(sharedWfoPool()).toBe(first)
      first.scoped('job-a')
      first.scoped('job-b')
      expect(ManualWorker.instances).toHaveLength(workersAfterFirst)

      const firstWorkers = [...ManualWorker.instances]
      resetSharedWfoPool()
      expect(firstWorkers.every((worker) => worker.terminated)).toBe(true)
      const second = sharedWfoPool()
      expect(second).not.toBe(first)
      resetSharedWfoPool()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
