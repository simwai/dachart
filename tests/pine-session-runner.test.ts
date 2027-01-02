// Session-reuse equivalence: the batch runner (one prepared
// session per setup, executed per candidate) must return, for every
// request, exactly what the single-run path returns — the reuse is
// an amortisation of the compile, never a second semantics. The
// comparison is the full result minus elapsedMs (the one field that
// is a clock reading, not a result). Every case runs its requests
// through ONE runner in sequence, because the failures this guards
// against are state leaks between consecutive runs: an input value
// inherited from the previous candidate, a property override that
// outlives its request, a session answering for candles it was not
// set up on.
//
// The mintick case pins an absolute fill price, not just the
// equality: runPineScript and the batch runner share the prepare, so
// if the prepare ever lost the derived symbol info, both paths would
// round fills to the engine's 0.01 default together and an
// equality-only test would stay green while every fill moved.

import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineHostData } from '../packages/shared/src/pine-host-data-interface.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { createPineSessionRunner } from '../packages/shared/src/pine-session-runner.js'
import { type PineSessionRunner } from '../packages/shared/src/pine-session-runner-interface.interface.js'
import { enumerateCandidates, type WfoDimension } from '../packages/shared/src/wfo.js'

const EMA_SOURCE = `//@version=5
strategy("WFO Fixture EMA", shorttitle="WFO EMA", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
fastLen = input.int(9, "Fast EMA length", minval=2, maxval=500, group="EMA")
slowLen = input.int(21, "Slow EMA length", minval=2, maxval=1000, group="EMA")
direction = input.string("Long only", "Direction", options=["Long only", "Long and short"], group="Entries")
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
plot(fast, "Fast EMA")
plot(slow, "Slow EMA")
goldenCross = ta.crossover(fast, slow)
deathCross = ta.crossunder(fast, slow)
if goldenCross
    strategy.entry("Long", strategy.long)
if deathCross
    if direction == "Long and short"
        strategy.entry("Short", strategy.short)
    else
        strategy.close("Long", comment="Death cross")
`

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
const START_MS = Date.UTC(2024, 0, 1)

/** The investigation's seeded random walk: prices carry four-plus
 * decimals, so the derived mintick is far below the engine's 0.01
 * default and fills land at full precision. */
function walkCandles(count: number): PineCandle[] {
  let state = 42
  const next = (): number => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return state / 2_147_483_648
  }
  const candles: PineCandle[] = []
  let close = 100
  for (let i = 0; i < count; i += 1) {
    const drift = 0.02 * Math.sin(i / 240) + 0.004
    const shock = (next() - 0.5) * 1.6
    const open = close
    close = Math.max(5, close + drift + shock)
    const high = Math.max(open, close) * (1 + next() * 0.004)
    const low = Math.min(open, close) * (1 - next() * 0.004)
    candles.push({
      time: START_MS + i * HOUR_MS,
      open,
      high,
      low,
      close,
      volume: 1_000 + Math.floor(next() * 500),
    })
  }
  return candles
}

function dailyCandles(count: number, base = 100): PineCandle[] {
  return Array.from({ length: count }, (_, i) => {
    const close = base + 15 * Math.sin(i / 4) + i * 0.03
    return {
      time: START_MS + i * DAY_MS,
      open: close,
      high: close * 1.01,
      low: close * 0.99,
      close,
      volume: 1_000,
    }
  })
}

function request(partial: Partial<PineRunRequest> & { source: string }): PineRunRequest {
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    symbol: 'BTCUSDT',
    timeframe: 'D',
    candles: dailyCandles(400),
    inputs: {},
    lean: true,
    ...partial,
  }
}

function strip(result: PineRunResult): string {
  const { elapsedMs, ...rest } = result
  void elapsedMs
  return JSON.stringify(rest)
}

/** Run every request through the one runner and through the
 * single-run path; return the indices where they disagree. */
function mismatches(runner: PineSessionRunner, requests: readonly PineRunRequest[]): number[] {
  const found: number[] = []
  for (const [index, candidate] of requests.entries()) {
    if (strip(runner.run(candidate)) !== strip(runPineScript(candidate))) {
      found.push(index)
    }
  }
  return found
}

const DIMENSIONS: readonly WfoDimension[] = [
  { inputId: 'input_0', kind: 'int', values: [5, 9, 14, 21] },
  { inputId: 'input_1', kind: 'int', values: [21, 34, 55] },
]
const BASE_INPUTS = { input_0: 9, input_1: 21, input_2: 'Long only' }

function gridRequests(candles: readonly PineCandle[]): PineRunRequest[] {
  return enumerateCandidates(DIMENSIONS, BASE_INPUTS).map((candidate) =>
    request({
      source: EMA_SOURCE,
      timeframe: '60',
      candles,
      inputs: candidate.inputs,
    }),
  )
}

describe('pine session runner equivalence', () => {
  it('reproduces the single-run path for a full candidate grid, twice over', () => {
    const runner = createPineSessionRunner()
    const requests = gridRequests(walkCandles(3_000))
    expect(mismatches(runner, requests)).toEqual([])
    // A second pass over the same grid: reuse across rounds must
    // not drift either (the session has now run every candidate).
    expect(mismatches(runner, requests)).toEqual([])
  })

  it('keeps fills at the derived mintick precision, not the engine default', () => {
    // Pinned against openpinescript 0.2.2 on the fixture above: the
    // first candidate's first fill. Under the engine's 0.01 default
    // mintick (a chart setup without the derived symbol info) the
    // same fill comes back as exactly 100.02.
    const first = gridRequests(walkCandles(3_000))[0] as PineRunRequest
    const viaRunner = createPineSessionRunner().run(first)
    const viaSingle = runPineScript(first)
    for (const result of [viaRunner, viaSingle]) {
      const trade = result.trades[0]
      expect(trade).toBeDefined()
      expect(trade?.entryPrice).toBe(100.02262710000001)
      expect(trade?.entryPrice).not.toBe(100.02)
    }
  })

  it('re-seeds inputs per run: an omitted input never inherits the previous value', () => {
    const runner = createPineSessionRunner()
    const requests = [
      request({ source: EMA_SOURCE, inputs: { input_0: 5, input_1: 34 } }),
      request({ source: EMA_SOURCE, inputs: {} }),
      request({ source: EMA_SOURCE, inputs: { input_0: 5, input_1: 34 } }),
      request({ source: EMA_SOURCE, inputs: { input_2: 'Long and short' } }),
      request({ source: EMA_SOURCE, inputs: {} }),
    ]
    expect(mismatches(runner, requests)).toEqual([])
  })

  it('follows the walk-forward request sequence on one runner', () => {
    // The runner's real access pattern: a probe and a static run on
    // the base inputs, a fold's train grid, the winner's OOS
    // re-measurement on a different slice, then the next fold's
    // train grid — candle changes and input changes interleaved.
    const candles = dailyCandles(400)
    const grid = (slice: readonly PineCandle[]): PineRunRequest[] =>
      enumerateCandidates(DIMENSIONS, BASE_INPUTS).map((candidate) =>
        request({ source: EMA_SOURCE, candles: slice, inputs: candidate.inputs }),
      )
    const requests = [
      request({ source: EMA_SOURCE, candles: candles.slice(0, 100), inputs: BASE_INPUTS }),
      request({ source: EMA_SOURCE, candles, inputs: BASE_INPUTS }),
      ...grid(candles.slice(0, 200)),
      request({
        source: EMA_SOURCE,
        candles: candles.slice(200),
        inputs: { input_0: 5, input_1: 21, input_2: 'Long only' },
      }),
      ...grid(candles.slice(0, 300)),
    ]
    expect(mismatches(createPineSessionRunner(), requests)).toEqual([])
  })

  it('matches on a v4 script with an untyped bool input', () => {
    const source = `//@version=4
strategy("v4 bool probe", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
len = input(9, "Len", type=input.integer, minval=2, maxval=50)
allowShort = input(true, "Allow short", type=input.bool)
fast = ema(close, len)
slow = ema(close, 21)
if crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if crossunder(fast, slow)
    if allowShort
        strategy.entry("Short", strategy.short)
    else
        strategy.close("Long")`
    const requests = [
      request({ source, inputs: { input_0: 9, input_1: true } }),
      request({ source, inputs: { input_0: 9, input_1: false } }),
      request({ source, inputs: { input_0: 20, input_1: true } }),
      request({ source, inputs: {} }),
    ]
    expect(mismatches(createPineSessionRunner(), requests)).toEqual([])
  })

  it('stays identical for a script with an na-default input', () => {
    const source = `//@version=5
strategy("na default probe", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
len = input.int(9, "Len", minval=2, maxval=50)
threshold = input.float(na, "Threshold")
fast = ta.ema(close, len)
slow = ta.ema(close, 21)
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.close("Long")
plot(threshold, "thr")`
    const requests = [
      request({ source, inputs: { input_0: 9 } }),
      request({ source, inputs: { input_0: 30, input_1: 42.5 } }),
      request({ source, inputs: { input_0: 9 } }),
      request({ source, inputs: { input_0: 12 } }),
    ]
    expect(mismatches(createPineSessionRunner(), requests)).toEqual([])
  })

  it('matches with request.security host data, including input-driven calc_bars_count', () => {
    const hostData: PineHostData = {
      securities: [{ symbol: 'NASDAQ:AAPL', timeframe: 'D', candles: dailyCandles(400, 1000) }],
    }
    const switching = `//@version=5
strategy("sec probe", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
mode = input.int(1, "Mode", minval=1, maxval=2)
daily = request.security("NASDAQ:AAPL", "D", close)
basis = mode == 1 ? daily : daily[1]
if ta.crossover(close, basis)
    strategy.entry("Long", strategy.long)
if ta.crossunder(close, basis)
    strategy.close("Long")`
    const depthVarying = `//@version=5
strategy("sec depth probe", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
depth = input.int(50, "Depth", minval=10, maxval=300)
daily = request.security("NASDAQ:AAPL", "D", close, calc_bars_count=depth)
avg = ta.sma(daily, 20)
if ta.crossover(close, avg)
    strategy.entry("Long", strategy.long)
if ta.crossunder(close, avg)
    strategy.close("Long")`
    const runner = createPineSessionRunner()
    const switchingRequests = [1, 2, 1, 2, 2, 1].map((mode) =>
      request({ source: switching, hostData, inputs: { input_0: mode } }),
    )
    const depthRequests = [50, 300, 10, 300, 50].map((depth) =>
      request({ source: depthVarying, hostData, inputs: { input_0: depth } }),
    )
    expect(mismatches(runner, switchingRequests)).toEqual([])
    expect(mismatches(runner, depthRequests)).toEqual([])
  })

  it('matches when request.security has no host data', () => {
    const source = `//@version=5
strategy("sec nodata probe", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
len = input.int(9, "Len", minval=2, maxval=50)
daily = request.security("NASDAQ:AAPL", "D", close)
fast = ta.ema(close, len)
slow = ta.ema(close, 21)
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.close("Long")`
    const requests = [9, 30, 5, 30].map((len) => request({ source, inputs: { input_0: len } }))
    expect(mismatches(createPineSessionRunner(), requests)).toEqual([])
  })

  it('prepares fresh when properties, candles or source change', () => {
    const runner = createPineSessionRunner()
    const byProperties = [
      request({ source: EMA_SOURCE, properties: { initial_capital: 5_000 } }),
      request({ source: EMA_SOURCE }),
      request({ source: EMA_SOURCE, properties: { initial_capital: 5_000 } }),
      request({
        source: EMA_SOURCE,
        properties: { initial_capital: 20_000, pyramiding: 2 },
      }),
    ]
    expect(mismatches(runner, byProperties)).toEqual([])

    const candlesA = dailyCandles(400)
    const candlesB = dailyCandles(300)
    const byCandles = [
      request({ source: EMA_SOURCE, candles: candlesA }),
      request({ source: EMA_SOURCE, candles: candlesB }),
      request({ source: EMA_SOURCE, candles: candlesA }),
    ]
    expect(mismatches(runner, byCandles)).toEqual([])

    const broken = `//@version=5
strategy("broken", overlay=true)
this is not pine at all :::`
    const bySource = [
      request({ source: broken }),
      request({ source: broken }),
      request({ source: EMA_SOURCE }),
      request({ source: broken }),
    ]
    expect(mismatches(runner, bySource)).toEqual([])
  })
})
