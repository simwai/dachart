import { describe, expect, it } from 'vitest'
import { isReactive, reactive } from 'vue'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.js'
import { plainWfoRequest } from '../apps/web/src/pine/wfo-pool.js'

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
