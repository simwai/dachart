import { describe, expect, it, vi } from 'vitest'
import { isReactive, reactive } from 'vue'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { plainWfoRequest, WfoPool } from '../apps/web/src/pine/wfo-pool.js'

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
          setTimeout(() => resolve({ settled: false }), 250),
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
