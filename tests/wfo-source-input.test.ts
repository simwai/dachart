import { readFileSync } from 'node:fs'

import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineInputValue } from '../packages/shared/src/pine-input-value.type.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import {
  computeStrategyMetrics,
  computeSternScoreByWindow,
} from '../packages/shared/src/strategy-metrics-helpers.js'
import { runSingleWindow } from '../apps/web/src/pine/wfo-runner.js'
import { type WfoCancelFlag } from '../apps/web/src/pine/wfo-cancel-flag.interface.js'
import { type WfoExecutor } from '../apps/web/src/pine/wfo-executor.interface.js'
import { type WfoProgress } from '../apps/web/src/pine/wfo-progress.interface.js'
import { type WfoRunContext } from '../apps/web/src/pine/wfo-run-context.interface.js'
import { type WfoConfig } from '../packages/shared/src/wfo.js'

// Regression suite for the 2026-12-31 production defect Simon
// screenshotted: a walk-forward run on Hull Suite State (a script
// with an input.source) reported "best score 0,0" after 16 trials.
// Cause: the WFO panel materialises the FULL input record — every
// input's reported currentValue, the source input's included. A
// source input's value is a series; the view can only report a
// scalar projection of it, and the engine has no host override for
// source inputs (a numeric override constant-folds the series), so
// every candidate run computed on a constant series, closed no
// trades and scored STERN exactly 0. The chart's own override
// builder never sent source inputs; the fix enforces the same rule
// in runPineScript, the one funnel every run passes through.

const HULL_SOURCE = readFileSync(
  new URL('../apps/web/src/pine/free-pack/hull-suite-state.pine', import.meta.url),
  'utf8',
)

const HOUR_MS = 3_600_000
const START_MS = Date.UTC(2025, 0, 1)

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hullCandles(count: number): PineCandle[] {
  const rand = mulberry32(7)
  const candles: PineCandle[] = []
  let close = 50_000
  for (let i = 0; i < count; i += 1) {
    const drift = Math.sin(i / 700) * 0.0016
    const shock = (rand() - 0.5) * 0.006
    const open = close
    close = close * (1 + drift + shock)
    const high = Math.max(open, close) * (1 + rand() * 0.0015)
    const low = Math.min(open, close) * (1 - rand() * 0.0015)
    candles.push({ time: START_MS + i * HOUR_MS, open, high, low, close, volume: 1_000 })
  }
  return candles
}

function runHull(inputs: Record<string, PineInputValue>, candles: PineCandle[]): PineRunResult {
  return runPineScript({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source: HULL_SOURCE,
    symbol: 'BTCUSDT',
    timeframe: '60',
    candles,
    inputs,
    properties: {},
    lean: true,
  })
}

describe('source input overrides', () => {
  it('a source override is ignored: the scripted source still runs', () => {
    const candles = hullCandles(3_000)
    const plain = runHull({}, candles)
    const plainMetrics = computeStrategyMetrics(plain, { timeframe: '1h', candles })
    expect(plainMetrics.totalTrades).toBeGreaterThan(0)
    // The value the input view reports for the source input — the
    // scalar the WFO panel used to feed back into every run.
    const sourceView = plain.inputs.find((input) => input.type === 'source')
    expect(sourceView).toBeDefined()
    const fedBack = runHull(
      { [sourceView?.id as string]: sourceView?.currentValue as number },
      candles,
    )
    const fedBackMetrics = computeStrategyMetrics(fedBack, { timeframe: '1h', candles })
    expect(fedBackMetrics.totalTrades).toBe(plainMetrics.totalTrades)
    expect(fedBackMetrics.sternScore).toBe(plainMetrics.sternScore)
    // Any other scalar is ignored the same way.
    const otherScalar = runHull({ [sourceView?.id as string]: 4 }, candles)
    expect(computeStrategyMetrics(otherScalar, { timeframe: '1h', candles }).totalTrades).toBe(
      plainMetrics.totalTrades,
    )
    // A non-source override still applies: the fix is not a blanket
    // drop of the override record.
    const lengthView = plain.inputs.find((input) => input.title === 'Length')
    const varied = runHull({ [lengthView?.id as string]: 21 }, candles)
    expect(computeStrategyMetrics(varied, { timeframe: '1h', candles }).totalTrades).not.toBe(
      plainMetrics.totalTrades,
    )
  }, 300_000)

  it('a WFO run over a source-input script scores its candidates for real', async () => {
    const candles = hullCandles(3_000)
    const config: WfoConfig = {
      mode: 'expanding',
      cadence: 'quarter',
      minTrainMonths: 6,
      minTrainBars: 100,
      score: 'stern',
      gate: false,
      dimensions: [{ inputId: 'input_1', kind: 'int', values: [21, 55] }],
      exclusions: [],
      fixedInputs: [],
      booleanPrePass: [],
      propertiesRef: {},
      tieBreakVersion: 1,
      validation: 'single-window',
      search: 'bayesian',
      budget: 4,
      seed: 42,
      preset: 'quick',
    }
    const ctx: WfoRunContext = {
      source: HULL_SOURCE,
      symbol: 'BTCUSDT',
      timeframe: '60',
      appTimeframe: '1h',
      candles,
      // The full materialised record, the source input's scalar
      // included — exactly what the panel hands the runner.
      baseInputs: {
        input_0: 'HMA',
        input_1: 55,
        input_2: 1,
        input_3: 14,
        input_4: 2,
        input_5: 1.25,
      },
      properties: {},
      config,
      initialCapital: 10_000,
      strategyTitle: 'Hull Suite State',
      dataSource: 'bybit',
      poolSize: 1,
    }
    const executor: WfoExecutor = {
      async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
        return ok(runPineScript(request))
      },
    }
    const progress: WfoProgress[] = []
    const outcome = await runSingleWindow(ctx, executor, (entry) => progress.push(entry), {
      cancelled: false,
    } as WfoCancelFlag)
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) {
      return
    }
    const trialProgress = progress.filter((entry) => entry.foldTrials !== undefined)
    expect(trialProgress.length).toBeGreaterThan(0)
    const lastTrial = trialProgress[trialProgress.length - 1]
    // The best score is a real score from trades that really closed,
    // not the constant 0 of the poisoned runs.
    expect(lastTrial?.bestScore).not.toBe(0)
    expect(lastTrial?.bestClosedTrades).toBeGreaterThan(0)
    const fold = outcome.value.folds[0]
    expect(fold?.trainScore).not.toBe(0)
    expect(fold?.trainScore).toBe(lastTrial?.bestScore)
  }, 300_000)
})

// ---------------------------------------------------------------------------
// Best-so-far tracking: a field of purely negative scores must report
// the least-negative best, never a parked 0 — in the record (grid)
// and in the live progress line (sampled).
// ---------------------------------------------------------------------------

const EMA_SOURCE = `//@version=5
strategy("WFO Fixture EMA", shorttitle="WFO EMA", overlay=true, initial_capital=10000)
fastLen = input.int(9, "Fast EMA length")
slowLen = input.int(21, "Slow EMA length")
direction = input.string("Long only", "Direction", options=["Long only", "Long and short"])
`

const DAY_MS = 86_400_000

function dailyCandles(count: number): PineCandle[] {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + i * 0.03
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

function fakeResult(pnls: readonly number[]): PineRunResult {
  const trades = pnls.map((pnl, i) => ({
    id: `t${i}`,
    direction: 'long' as const,
    entryTimeMs: START_MS + i * DAY_MS,
    entryPrice: 100,
    exitTimeMs: START_MS + (i + 1) * DAY_MS,
    exitPrice: 100 + pnl,
    qty: 1,
    pnl,
  }))
  let equity = 10_000
  const equityPoints = [{ timeMs: START_MS, equity }]
  for (const pnl of pnls) {
    equity += pnl
    equityPoints.push({ timeMs: START_MS + equityPoints.length * DAY_MS, equity })
  }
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
    trades,
    openPosition: undefined,
    summary: undefined,
    equity: equityPoints,
    errors: [],
    warnings: [],
    logs: [],
    logsTotal: 0,
    logsCapped: false,
    barsProcessed: 0,
    elapsedMs: 0,
  }
}

// Every candidate loses; the least-bad loss differs per candidate so
// the true best is a specific negative number.
const LOSSES: Readonly<Record<string, readonly number[]>> = {
  '9/21': [-30, -10],
  '9/34': [-25, -5],
  '21/21': [-40, -20],
  '21/34': [-15, -2],
}

class LosingExecutor implements WfoExecutor {
  async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    const key = `${String(request.inputs?.['input_0'])}/${String(request.inputs?.['input_1'])}`
    return ok(fakeResult(LOSSES[key] ?? [-30, -10]))
  }
}

function emaContext(config: WfoConfig): WfoRunContext {
  return {
    source: EMA_SOURCE,
    symbol: 'BTCUSDT',
    timeframe: 'D',
    appTimeframe: '1d',
    candles: dailyCandles(400),
    baseInputs: { input_0: 9, input_1: 21, input_2: 'Long only' },
    properties: {},
    config,
    initialCapital: 10_000,
    strategyTitle: 'WFO Fixture EMA',
    dataSource: 'bybit',
    poolSize: 1,
  }
}

const emaBaseConfig: WfoConfig = {
  mode: 'expanding',
  cadence: 'quarter',
  minTrainMonths: 6,
  minTrainBars: 100,
  score: 'stern',
  gate: false,
  dimensions: [
    { inputId: 'input_0', kind: 'int', values: [9, 21] },
    { inputId: 'input_1', kind: 'int', values: [21, 34] },
  ],
  exclusions: [],
  fixedInputs: [],
  booleanPrePass: [],
  propertiesRef: {},
  tieBreakVersion: 1,
  validation: 'single-window',
  preset: 'quick',
}

describe('best-so-far tracking with an all-negative field', () => {
  it('the record keeps the least-negative best as the winner score', async () => {
    const outcome = await runSingleWindow(
      emaContext({ ...emaBaseConfig, search: 'grid' }),
      new LosingExecutor(),
      () => {},
      { cancelled: false } as WfoCancelFlag,
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) {
      return
    }
    // The runner scores by the metrics' STERN, which since
    // 2027-01-02 is the window reading of the fixture's own daily
    // equity curve (fakeResult builds one point per day).
    const expectedBest = Math.max(
      ...Object.values(LOSSES).map((pnls) => computeSternScoreByWindow(fakeResult(pnls).equity)),
    )
    expect(expectedBest).toBeLessThan(0)
    const fold = outcome.value.folds[0]
    expect(fold?.trainScore).toBe(expectedBest)
    expect(fold?.winnerVaried).toEqual({ input_0: 21, input_1: 34 })
    expect(fold?.curve[fold.curve.length - 1]).toBe(expectedBest)
  })

  it('the live progress reports the negative best, never a parked 0', async () => {
    const progress: WfoProgress[] = []
    const outcome = await runSingleWindow(
      emaContext({
        ...emaBaseConfig,
        dimensions: [
          { inputId: 'input_0', kind: 'int', values: [9] },
          { inputId: 'input_1', kind: 'int', values: [21] },
        ],
        search: 'bayesian',
        budget: 3,
        seed: 42,
      }),
      new LosingExecutor(),
      (entry) => progress.push(entry),
      { cancelled: false } as WfoCancelFlag,
    )
    expect(outcome.ok).toBe(true)
    const trialProgress = progress.filter((entry) => entry.foldTrials !== undefined)
    expect(trialProgress.length).toBeGreaterThan(0)
    const lastTrial = trialProgress[trialProgress.length - 1]
    expect(lastTrial?.bestScore).toBe(computeSternScoreByWindow(fakeResult([-30, -10]).equity))
    expect(lastTrial?.bestScore).toBeLessThan(0)
    expect(lastTrial?.bestClosedTrades).toBe(2)
  })
})
