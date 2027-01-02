// The debugger's variable list must speak source-level names. The
// compiler instantiates a function's locals once per call site and
// encodes that in the generated name
// (`opsv2_$fn_<fn>@L<line>:C<col>|opsv2_$fn_<fn>$opsv2_<local>`, one
// frame per nesting level); these tests pin the decoding of that
// encoding and the end-to-end list a halt presents for the script
// class from Simon's 2026-12-24 screenshot (a multi-return
// rollingPercentile-style function). Synthetic candles only -- no
// external fixtures.

import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineDebugRequest } from '../packages/shared/src/pine-debug-request.interface.js'
import { debugPineScript, displayVariableName } from '../apps/web/src/pine/pine-debugger.js'

function makeCandles(count: number): PineCandle[] {
  const candles: PineCandle[] = []
  let price = 100
  for (let i = 0; i < count; i += 1) {
    price += Math.sin(i * 0.7) * 1.3
    candles.push({
      time: 1_700_000_000_000 + i * 3_600_000,
      open: price,
      high: price + 1.1,
      low: price - 0.9,
      close: price + 0.4,
      volume: 1000 + i,
    })
  }
  return candles
}

function debugAtBar(source: string, candles: PineCandle[], targetBar: number): PineDebugRequest {
  return {
    run: {
      protocolVersion: PINE_PROTOCOL_VERSION,
      source,
      symbol: 'BTCUSDT',
      timeframe: '60',
      candles,
      inputs: {},
    },
    mode: 'bar',
    targetBar,
    breakpoints: [],
  }
}

const MULTI_RETURN_SOURCE = `//@version=5
indicator("probe", overlay=true)

rollingPercentile(src, len) =>
    sorted = array.new_float(0)
    for i = 0 to len - 1
        array.push(sorted, src[i])
    array.sort(sorted)
    result = array.get(sorted, math.floor(0.5 * (len - 1)))
    available = array.size(sorted) >= 20
    sampleSize = array.size(sorted)
    [result, available, sampleSize]

atrV = ta.atr(14)
exitReason = 0
[pctl, avail, tb] = rollingPercentile(close, 30)
plot(pctl)
`

const NESTED_SOURCE = `//@version=5
indicator("probe2", overlay=true)

inner(x) =>
    doubled = x * 2
    doubled

outerFn(v, len) =>
    total = 0.0
    acc = inner(v)
    for i = 0 to len - 1
        total += v[i]
    avg = total / len
    [avg, acc]

a = outerFn(close, 5)
b = close > open ? outerFn(high, 3) : na
c = 0.0
for j = 0 to 2
    c += outerFn(low, 2)
plot(a)
plot(b)
plot(c)
`

describe('displayVariableName', () => {
  it('leaves global user variables untouched', () => {
    expect(displayVariableName('opsv2_atrV')).toBe('atrV')
    expect(displayVariableName('atrV')).toBe('atrV')
  })

  it("decodes the screenshot's call-site-scoped local", () => {
    expect(
      displayVariableName(
        'opsv2_$fn_rollingPercentile@L280:C28|opsv2_$fn_rollingPercentile$opsv2_result',
      ),
    ).toBe('rollingPercentile (line 280:29) → result')
    expect(
      displayVariableName(
        'opsv2_$fn_rollingPercentile@L280:C28|opsv2_$fn_rollingPercentile$opsv2_available',
      ),
    ).toBe('rollingPercentile (line 280:29) → available')
  })

  it('decodes a nested call chain outermost-first', () => {
    expect(
      displayVariableName(
        'opsv2_$fn_outerFn@L16:C4|opsv2_$fn_inner@L10:C10|opsv2_$fn_inner$opsv2_doubled',
      ),
    ).toBe('outerFn (line 16:5) → inner (line 10:11) → doubled')
  })

  it('decodes a call-chain-free scoped local', () => {
    expect(displayVariableName('opsv2_$fn_foo$opsv2_bar')).toBe('foo → bar')
    expect(displayVariableName('$fn_foo$opsv2_bar')).toBe('foo → bar')
  })
})

describe('debugger variable list for function locals', () => {
  it("presents a multi-return function's locals under source-level names with values", () => {
    const result = debugPineScript(debugAtBar(MULTI_RETURN_SOURCE, makeCandles(40), 34))
    expect(result.errors).toHaveLength(0)
    const vars = result.halt?.variables ?? []
    const byName = new Map(vars.map((variable) => [variable.name, variable.value]))

    // No listed row may leak the compiler's encoding.
    for (const variable of vars) {
      expect(variable.name).not.toContain('$')
      expect(variable.name).not.toContain('opsv2_')
      expect(variable.name).not.toContain('|')
    }

    // Globals keep their plain names and values.
    expect(byName.get('atrV')).toBeCloseTo(2.1483570661346474, 9)
    expect(byName.get('exitReason')).toBe(0)
    expect(byName.get('tb')).toBe(30)

    // The function's locals ride along with the call site that created
    // them (line 16 is the `rollingPercentile(close, 30)` call), and
    // `result` agrees with the tuple element it was destructured into.
    expect(byName.get('rollingPercentile (line 16:21) → result')).toBe(byName.get('pctl'))
    expect(byName.get('rollingPercentile (line 16:21) → available')).toBe(true)
    expect(byName.get('rollingPercentile (line 16:21) → sampleSize')).toBe(30)
    expect(byName.has('rollingPercentile (line 16:21) → sorted')).toBe(true)
  })

  it('keeps one row per call site for nested and repeated calls', () => {
    const result = debugPineScript(debugAtBar(NESTED_SOURCE, makeCandles(30), 9))
    expect(result.errors).toHaveLength(0)
    const names = (result.halt?.variables ?? []).map((variable) => variable.name)
    // The same local of the same function appears once per call site,
    // told apart by the call chain -- including the loop call at
    // line 20, whose chain starts from a different outermost frame.
    expect(names).toContain('outerFn (line 16:5) → inner (line 10:11) → doubled')
    expect(names).toContain('outerFn (line 20:10) → inner (line 10:11) → doubled')
    expect(names).toContain('outerFn (line 16:5) → avg')
    expect(names.filter((name) => name.endsWith('→ doubled'))).toHaveLength(3)
    for (const name of names) {
      expect(name).not.toContain('$')
      expect(name).not.toContain('opsv2_')
    }
  })
})
