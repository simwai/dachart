import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { runWalkForward } from '../apps/web/src/pine/wfo-runner.js'
import { type WfoExecutor } from '../apps/web/src/pine/wfo-executor.interface.js'
import { type WfoRunContext } from '../apps/web/src/pine/wfo-run-context.interface.js'
import type { WfoConfig } from '../packages/shared/src/wfo.js'
import { type WfoRunRecord } from '../packages/shared/src/wfo-run-record.interface.js'

// The engineered leak case (spec §7.3 tests 2 and 3). The price path
// is three steps: 100 (bars 0–99), 110 (bars 100–249), 130 (bars
// 250–399). The script enters long when close crosses 105 (signal
// bar 100, fill at bar 101's open = 110) and closes when close
// crosses 125 (signal bar 250, fill at bar 251's open = 130): one
// profitable trade whose entry sits in fold 1's train window and
// whose exit sits in fold 1's OOS window. A leaky implementation
// would book that exit into fold 1's train score; a window-blind one
// would book the trade into fold 1's or fold 2's OOS metrics.
const LEAK_SOURCE = `//@version=5
strategy("WFO Leak Fixture", shorttitle="WFO Leak", overlay=true, initial_capital=10000, default_qty_type=strategy.percent_of_equity, default_qty_value=100)
len = input.int(14, "Length", minval=2, maxval=100)
plot(ta.ema(close, len), "EMA")
if ta.crossover(close, 105)
    strategy.entry("L", strategy.long)
if ta.crossover(close, 125)
    strategy.close("L")
`

const DAY_MS = 86_400_000
const START_MS = Date.UTC(2024, 0, 1)

function stepCandles(): PineCandle[] {
  return Array.from({ length: 400 }, (_, i) => {
    const close = i < 100 ? 100 : i < 250 ? 110 : 130
    return {
      time: START_MS + i * DAY_MS,
      open: close,
      high: close * 1.001,
      low: close * 0.999,
      close,
      volume: 1_000,
    }
  })
}

function leakConfig(gate: boolean): WfoConfig {
  return {
    mode: 'expanding',
    cadence: 'quarter',
    minTrainMonths: 6,
    minTrainBars: 100,
    score: 'stern',
    gate,
    dimensions: [{ inputId: 'len', kind: 'int', values: [14] }],
    exclusions: [],
    fixedInputs: [],
    booleanPrePass: [],
    propertiesRef: {},
    tieBreakVersion: 1,
  }
}

function leakContext(gate: boolean): WfoRunContext {
  return {
    source: LEAK_SOURCE,
    symbol: 'BTCUSDT',
    timeframe: 'D',
    appTimeframe: '1d',
    candles: stepCandles(),
    baseInputs: { len: 14 },
    properties: {},
    config: leakConfig(gate),
    initialCapital: 10_000,
    strategyTitle: 'WFO Leak Fixture',
    dataSource: 'bybit',
    poolSize: 1,
  }
}

class RecordingExecutor implements WfoExecutor {
  readonly requests: PineRunRequest[] = []

  async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    this.requests.push(request)
    return ok(runPineScript(request))
  }
}

async function runLeak(
  gate: boolean,
): Promise<{ record: WfoRunRecord; executor: RecordingExecutor }> {
  const executor = new RecordingExecutor()
  const outcome = await runWalkForward(leakContext(gate), executor, () => {}, { cancelled: false })
  if (!outcome.ok) {
    throw new Error(`expected a completed run, got ${outcome.error.kind}`)
  }
  return { record: outcome.value, executor }
}

describe('no-leak construction (spec §7.3.2)', () => {
  it("never lets the OOS exit into fold 1's train measurement", async () => {
    const { record, executor } = await runLeak(true)
    // The trade exists in the data: the static full-window run sees
    // exactly one closed, profitable trade.
    expect(record.staticTrades).toBe(1)
    expect(record.staticResult.netProfit).toBeGreaterThan(0)
    // Fold 1's train slice ends at bar 182, before the exit: zero
    // closed trades, STERN 0, and the gate blocks the fold — no OOS
    // measurement is performed for it at all.
    const fold1 = record.folds[0]
    expect(fold1?.trainScore).toBe(0)
    expect(fold1?.gate).toBe('blocked')
    expect(fold1?.oos).toBeNull()
    expect(fold1?.trades).toEqual([])
    // Construction proof: fold 1's only candidate run (one
    // candidate in this space) was sliced at exactly 182 bars.
    const fold1Runs = executor.requests.filter((request) => request.candles.length === 182)
    expect(fold1Runs).toHaveLength(1)
  }, 60_000)

  it("excludes the spanning trade from every fold's OOS metrics", async () => {
    const { record } = await runLeak(false)
    // Gate off, fold 1 is measured: its winner run contains the
    // closed trade, but the entry (bar 101) is outside the OOS
    // window, so the fold books nothing.
    for (const fold of record.folds) {
      expect(fold.oos).not.toBeNull()
      expect(fold.oos?.closedTrades).toBe(0)
      expect(fold.trades).toEqual([])
    }
    expect(record.stitched.closedTrades).toBe(0)
    expect(record.stitched.netProfit).toBe(0)
  }, 60_000)
})

describe('gate behaviour (spec §7.3.3)', () => {
  it('keeps the stitched curve at one point per OOS bar across blocked folds', async () => {
    const { record } = await runLeak(true)
    // All three folds are gate-blocked here (STERN needs 20 train
    // trades; this fixture has at most one), and the stitch still
    // carries every OOS bar as a flat segment at the capital level.
    expect(record.folds.every((fold) => fold.gate === 'blocked')).toBe(true)
    expect(record.stitchedEquity).toHaveLength(218)
    expect(record.stitchedEquity.every((point) => point.equity === 10_000)).toBe(true)
  }, 60_000)
})
