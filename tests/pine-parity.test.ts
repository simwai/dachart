// The parity fixture harness (pine parity SPEC, phase P0): fixture
// scripts with TV-documented expected outputs, executed through the
// app's own runner, so a parity claim is a test and not prose. An
// engine upgrade that changes any of these behaviours fails here
// before it can quietly change a backtest number.
//
// Coverage map (the SPEC's audit rows, §A):
//  - same-symbol HTF causal alignment + lookahead defaults (#6, #9):
//    tests/pine-security-lookahead.test.ts — referenced, not repeated.
//  - host-data supply for request.* (#8, #10) and the max_bars_back
//    floor (#3): tests/pine-host-data.test.ts.
//  - this file: fill timing (#13), pyramiding (#17), bool-na
//    versioning (#22), dynamic requests (#23), drawing caps (#24).
// Fixtures use small synthetic series whose expected values are
// computable by hand; every expectation below states its arithmetic.

import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'

const HOUR_MS = 3_600_000
const START_MS = Date.UTC(2026, 0, 5, 0, 0, 0)

/** Ramp bars: bar i opens/closes at 100 + i, so fills are identifiable by price. */
function rampBars(count: number): PineCandle[] {
  return Array.from({ length: count }, (_, i) => ({
    time: START_MS + i * HOUR_MS,
    open: 100 + i,
    high: 101 + i,
    low: 99 + i,
    close: 100 + i,
    volume: 10,
  }))
}

interface Fixture {
  readonly name: string
  readonly source: string
  readonly bars: readonly PineCandle[]
  readonly check: (result: PineRunResult) => void
}

function seriesValues(result: PineRunResult, title: string): Array<number | null> {
  const series = result.series.find((candidate) => candidate.title === title)
  if (!series) throw new Error(`series "${title}" missing from the run result`)
  return series.data.map((point) => (point === null ? null : (point.value ?? null)))
}

const FIXTURES: readonly Fixture[] = [
  {
    // Audit #13: a market order placed on bar 0 fills at bar 1's open
    // by default — the signal bar's own prices are never the fill.
    name: "market order fills at the next bar's open by default",
    source: `//@version=5
strategy("fill timing", initial_capital = 10000, default_qty_type = strategy.fixed, default_qty_value = 1)
if bar_index == 0
    strategy.entry("L", strategy.long)
if bar_index == 2
    strategy.close("L")`,
    bars: rampBars(5),
    check: (result) => {
      expect(result.errors).toEqual([])
      expect(result.trades).toHaveLength(1)
      // Entry at bar 1's open (101), close fills at bar 3's open (103).
      expect(result.trades[0]?.entryPrice).toBe(101)
      expect(result.trades[0]?.exitPrice).toBe(103)
      expect(result.trades[0]?.pnl).toBe(2)
    },
  },
  {
    // Audit #13: process_orders_on_close moves the fill to the
    // signal bar's own close.
    name: "process_orders_on_close fills at the signal bar's close",
    source: `//@version=5
strategy("pooc", process_orders_on_close = true, initial_capital = 10000, default_qty_type = strategy.fixed, default_qty_value = 1)
if bar_index == 0
    strategy.entry("L", strategy.long)
if bar_index == 2
    strategy.close("L")`,
    bars: rampBars(5),
    check: (result) => {
      expect(result.errors).toEqual([])
      expect(result.trades).toHaveLength(1)
      // Entry at bar 0's close (100), exit at bar 2's close (102).
      expect(result.trades[0]?.entryPrice).toBe(100)
      expect(result.trades[0]?.exitPrice).toBe(102)
    },
  },
  {
    // Audit #17: pyramiding = 0 (the default is 1 in the declaration
    // below) blocks the second entry while the first is open.
    name: 'pyramiding blocks a second entry while the first is open',
    source: `//@version=5
strategy("pyr", pyramiding = 1, initial_capital = 10000, default_qty_type = strategy.fixed, default_qty_value = 1)
if bar_index == 0
    strategy.entry("A", strategy.long)
if bar_index == 1
    strategy.entry("B", strategy.long)
plot(strategy.position_size, "pos")`,
    bars: rampBars(4),
    check: (result) => {
      expect(result.errors).toEqual([])
      // One contract throughout: B never adds to A.
      expect(seriesValues(result, 'pos')).toEqual([0, 1, 1, 1])
    },
  },
  {
    // Audit #22: in v5 a bool can be na and behaves three-valued —
    // na(b) is true, and b in a condition counts as false.
    name: 'v5 bool na is three-valued',
    source: `//@version=5
indicator("boolna")
bool b = na
plot(b ? 1 : 0, "cond")
plot(na(b) ? 1 : 0, "isna")`,
    bars: rampBars(3),
    check: (result) => {
      expect(result.errors).toEqual([])
      expect(seriesValues(result, 'cond')).toEqual([0, 0, 0])
      expect(seriesValues(result, 'isna')).toEqual([1, 1, 1])
    },
  },
  {
    // Audit #22: the same script is a transpile error in v6.
    name: 'v6 rejects a bool na at transpile time',
    source: `//@version=6
indicator("boolna6")
bool b = na
plot(b ? 1 : 0, "cond")`,
    bars: rampBars(3),
    check: (result) => {
      expect(result.errors.some((error) => error.message.includes("cannot be 'na'"))).toBe(true)
    },
  },
  {
    // Audit #23: with dynamic_requests off, a request inside a loop
    // is a compile error naming the rule.
    name: 'v5 dynamic_requests=false rejects a request inside a loop',
    source: `//@version=5
indicator("dyn", dynamic_requests = false)
s = 0.0
for i = 1 to 2
    s += request.security(syminfo.tickerid, "D", close)
plot(s, "s")`,
    bars: rampBars(3),
    check: (result) => {
      expect(result.errors.some((error) => error.message.toLowerCase().includes('dynamic'))).toBe(
        true,
      )
    },
  },
  {
    // Audit #24: the drawing garbage collector reproduces TV's
    // measured sawtooth — pile up to cap + 5, cut back to the cap —
    // so 60 labels at the default cap of 50 leave 54 standing.
    name: 'drawing GC sawtooth leaves cap + 4 after 60 labels at cap 50',
    source: `//@version=5
indicator("draw")
if bar_index == 9
    for i = 1 to 60
        label.new(bar_index, close, str.tostring(i))
plot(close, "c")`,
    bars: rampBars(10),
    check: (result) => {
      expect(result.errors).toEqual([])
      expect(result.drawingsTotal).toBe(54)
    },
  },
]

describe('pine parity fixtures', () => {
  for (const fixture of FIXTURES) {
    it(fixture.name, () => {
      const result = runPineScript({
        protocolVersion: PINE_PROTOCOL_VERSION,
        source: fixture.source,
        symbol: 'BTCUSDT',
        timeframe: '60',
        candles: fixture.bars,
        inputs: {},
      })
      fixture.check(result)
    })
  }
})
