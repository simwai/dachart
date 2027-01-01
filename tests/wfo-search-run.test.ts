import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { runSingleWindow, runWalkForward } from '../apps/web/src/pine/wfo-runner.js'
import { type WfoCancelFlag } from '../apps/web/src/pine/wfo-cancel-flag.interface.js'
import { type WfoExecutor } from '../apps/web/src/pine/wfo-executor.interface.js'
import { type WfoRunContext } from '../apps/web/src/pine/wfo-run-context.interface.js'
import { type WfoConfig } from '../packages/shared/src/wfo.js'
import { resolveWfoAxes } from '../packages/shared/src/wfo-axes-helpers.js'

// Same fixture as wfo-run.test.ts (EMA cross, 400 daily bars): the
// space fast {9, 21} × slow {21, 34} with fast >= slow excluded
// leaves exactly three candidates, so a budget of 2 samples and a
// budget of 60 must fall back to exhaustive enumeration.
const FIXTURE_SOURCE = `//@version=5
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

const DAY_MS = 86_400_000
const START_MS = Date.UTC(2024, 0, 1)

function fixtureCandles(): PineCandle[] {
  return Array.from({ length: 400 }, (_, i) => {
    const close = 100 + 15 * Math.sin(i / 4) + i * 0.03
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

const baseConfig: WfoConfig = {
  mode: 'expanding',
  cadence: 'quarter',
  minTrainMonths: 6,
  minTrainBars: 100,
  score: 'stern',
  gate: true,
  dimensions: [
    { inputId: 'fastLen', kind: 'int', values: [9, 21] },
    { inputId: 'slowLen', kind: 'int', values: [21, 34] },
  ],
  exclusions: [{ inputId: 'fastLen', op: 'gte', otherInputId: 'slowLen' }],
  fixedInputs: [{ id: 'direction', value: 'Long only', reason: 'categorical-fixed' }],
  booleanPrePass: [],
  propertiesRef: {},
  tieBreakVersion: 1,
}

class InProcessExecutor implements WfoExecutor {
  readonly requests: PineRunRequest[] = []

  async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    this.requests.push(request)
    return ok(runPineScript(request))
  }
}

const neverCancelled: WfoCancelFlag = { cancelled: false }

function fixtureContext(config: WfoConfig): WfoRunContext {
  return {
    source: FIXTURE_SOURCE,
    symbol: 'BTCUSDT',
    timeframe: 'D',
    appTimeframe: '1d',
    candles: fixtureCandles(),
    baseInputs: { fastLen: 9, slowLen: 21, direction: 'Long only' },
    properties: {},
    config,
    initialCapital: 10_000,
    strategyTitle: 'WFO Fixture EMA',
    dataSource: 'bybit',
    poolSize: 1,
  }
}

describe('single-window validation', () => {
  const quickConfig: WfoConfig = {
    ...baseConfig,
    validation: 'single-window',
    search: 'bayesian',
    budget: 2,
    seed: 42,
    preset: 'quick',
  }

  it('searches the full window once, with no out-of-sample claim', async () => {
    const outcome = await runSingleWindow(
      fixtureContext(quickConfig),
      new InProcessExecutor(),
      () => {},
      neverCancelled,
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) {
      return
    }
    const record = outcome.value
    expect(record.coverage).toBe('complete')
    expect(record.foldsTotal).toBe(1)
    expect(record.folds).toHaveLength(1)
    const fold = record.folds[0]
    expect(fold?.gate).toBe('off')
    expect(fold?.oos).toBeNull()
    expect(fold?.candidateCount).toBe(2)
    expect(fold?.curve).toHaveLength(2)
    expect(fold?.trainStartMs).toBe(START_MS)
    expect(fold?.trainEndMs).toBe(START_MS + 399 * DAY_MS)
    // The headline is the winner's window result, and the trades
    // are the winner's — the candidate's own numbers, nothing else.
    expect(record.stitched.closedTrades).toBe(record.stitchedTrades.length)
    expect(record.stitchedTrades.length).toBeGreaterThan(0)
    expect(record.staticTrades).toBeGreaterThan(0)
    expect(resolveWfoAxes(record.config)).toEqual({
      validation: 'single-window',
      search: 'bayesian',
      budget: 2,
      seed: 42,
      preset: 'quick',
    })
    expect(record.exhaustive).toBeUndefined()
  }, 120_000)

  it('is deterministic under its stored seed', async () => {
    const first = await runSingleWindow(
      fixtureContext(quickConfig),
      new InProcessExecutor(),
      () => {},
      neverCancelled,
    )
    const second = await runSingleWindow(
      fixtureContext(quickConfig),
      new InProcessExecutor(),
      () => {},
      neverCancelled,
    )
    expect(first.ok && second.ok).toBe(true)
    if (first.ok && second.ok) {
      expect(second.value.folds[0]?.winnerVaried).toEqual(first.value.folds[0]?.winnerVaried)
      expect(second.value.folds[0]?.trainScore).toEqual(first.value.folds[0]?.trainScore)
      expect(second.value.folds[0]?.curve).toEqual(first.value.folds[0]?.curve)
    }
  }, 120_000)
})

describe('sampled walk-forward', () => {
  it('spends exactly the per-fold budget in every fold', async () => {
    const config: WfoConfig = {
      ...baseConfig,
      validation: 'walk-forward',
      search: 'random',
      budget: 2,
      seed: 7,
      preset: 'custom',
    }
    const outcome = await runWalkForward(
      fixtureContext(config),
      new InProcessExecutor(),
      () => {},
      neverCancelled,
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) {
      return
    }
    expect(outcome.value.folds.map((fold) => fold.candidateCount)).toEqual([2, 2, 2])
    for (const fold of outcome.value.folds) {
      expect(fold.curve).toHaveLength(2)
    }
    expect(outcome.value.exhaustive).toBeUndefined()
  }, 120_000)

  it('labels the run exhaustive when the space fits the budget', async () => {
    const config: WfoConfig = {
      ...baseConfig,
      validation: 'walk-forward',
      search: 'bayesian',
      budget: 60,
      seed: 42,
      preset: 'walk-forward-validation',
    }
    const outcome = await runWalkForward(
      fixtureContext(config),
      new InProcessExecutor(),
      () => {},
      neverCancelled,
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) {
      return
    }
    expect(outcome.value.exhaustive).toBe(true)
    expect(outcome.value.folds.map((fold) => fold.candidateCount)).toEqual([3, 3, 3])
  }, 120_000)

  it('never lets a sampled fold see bars past its boundary', async () => {
    const config: WfoConfig = {
      ...baseConfig,
      gate: false,
      validation: 'walk-forward',
      search: 'bayesian',
      budget: 2,
      seed: 42,
      preset: 'walk-forward-validation',
    }
    const executor = new InProcessExecutor()
    const outcome = await runWalkForward(fixtureContext(config), executor, () => {}, neverCancelled)
    expect(outcome.ok).toBe(true)
    const counts = new Map<number, number>()
    for (const request of executor.requests) {
      counts.set(request.candles.length, (counts.get(request.candles.length) ?? 0) + 1)
    }
    // Probe (366) + static (400); per fold: 2 train runs sliced at
    // the boundary (182 / 274 / 366) and 1 winner run sliced at the
    // OOS end (274 / 366 / 400). The sampled path slices exactly
    // like the grid path — the search changes proposals, never
    // windows.
    expect(counts.get(182)).toBe(2)
    expect(counts.get(274)).toBe(3)
    expect(counts.get(366)).toBe(4)
    expect(counts.get(400)).toBe(2)
    expect(executor.requests).toHaveLength(11)
  }, 120_000)
})
