import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { runWalkForward } from '../apps/web/src/pine/wfo-runner.js'
import { type WfoCancelFlag } from '../apps/web/src/pine/wfo-cancel-flag.interface.js'
import { type WfoExecutor } from '../apps/web/src/pine/wfo-executor.interface.js'
import { type WfoRunContext } from '../apps/web/src/pine/wfo-run-context.interface.js'
import { wfoConfigHash, type WfoConfig } from '../packages/shared/src/wfo.js'
import { type WfoRunRecord } from '../packages/shared/src/wfo-run-record.interface.js'

// WFO-FIX-1 (spec §10): 400 daily bars from 2024-01-01 UTC, the EMA
// cross sample with defaults fast 9 / slow 21 and direction fixed to
// "Long only" (an R4 fixed reading). Space: fastLen {9, 21} ×
// slowLen {21, 34} with the fast >= slow space rule applied, leaving
// exactly three candidates: (9,21), (9,34), (21,34). Expanding folds,
// quarterly cadence, 6-month minimum train: fold 1 trains bars
// 0–181 and tests 182–273, fold 2 trains 0–273 and tests 274–365,
// fold 3 trains 0–365 and tests 366–399 (partial).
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

const fixtureConfig: WfoConfig = {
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

const gateOffConfig: WfoConfig = { ...fixtureConfig, gate: false }

function fixtureContext(config: WfoConfig, poolSize = 1): WfoRunContext {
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
    poolSize,
  }
}

class InProcessExecutor implements WfoExecutor {
  readonly requests: PineRunRequest[] = []

  async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    this.requests.push(request)
    return ok(runPineScript(request))
  }
}

/** Same runs, but completion order is scrambled by input-dependent
 * delays, the way a multi-worker pool actually behaves. */
class DelayedExecutor implements WfoExecutor {
  readonly requests: PineRunRequest[] = []

  async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    this.requests.push(request)
    const fast = typeof request.inputs.fastLen === 'number' ? request.inputs.fastLen : 0
    const slow = typeof request.inputs.slowLen === 'number' ? request.inputs.slowLen : 0
    await new Promise((resolve) => setTimeout(resolve, (fast + slow) % 5))
    return ok(runPineScript(request))
  }
}

const neverCancelled: WfoCancelFlag = { cancelled: false }

async function runFixture(
  config: WfoConfig,
  executor: WfoExecutor = new InProcessExecutor(),
  poolSize = 1,
): Promise<WfoRunRecord> {
  const outcome = await runWalkForward(
    fixtureContext(config, poolSize),
    executor,
    () => {},
    neverCancelled,
  )
  if (!outcome.ok) {
    throw new Error(`expected a completed run, got ${outcome.error.kind}`)
  }
  return outcome.value
}

const CANDIDATE_TUPLES = ['9,21', '9,34', '21,34']

describe('WFO-FIX-1 end to end', () => {
  it('produces the specced folds and candidate counts (gate on, as specced)', async () => {
    const record = await runFixture(fixtureConfig)
    expect(record.coverage).toBe('complete')
    expect(record.foldsTotal).toBe(3)
    expect(record.folds).toHaveLength(3)
    expect(record.folds.map((fold) => fold.candidateCount)).toEqual([3, 3, 3])
    expect(record.folds.map((fold) => fold.trainEndMs)).toEqual([
      Date.UTC(2024, 6, 1),
      Date.UTC(2024, 9, 1),
      Date.UTC(2025, 0, 1),
    ])
    expect(record.folds[2]?.partial).toBe(true)
    for (const fold of record.folds) {
      const tuple = `${fold.winnerVaried.fastLen},${fold.winnerVaried.slowLen}`
      expect(CANDIDATE_TUPLES).toContain(tuple)
      expect(fold.winnerInputs?.direction).toBe('Long only')
    }
    // One stitched point per OOS bar: 92 + 92 + 34, flat segments
    // included for any gate-blocked fold.
    expect(record.stitchedEquity).toHaveLength(218)
    expect(record.stitchedEquity[0]?.timeMs).toBe(Date.UTC(2024, 6, 1))
    expect(record.config.fixedInputs).toEqual([
      { id: 'direction', value: 'Long only', reason: 'categorical-fixed' },
    ])
  }, 120_000)

  it('keeps the static defaults result strictly separate', async () => {
    const record = await runFixture(gateOffConfig)
    expect(record.staticTrades).toBeGreaterThan(0)
    expect(record.staticResult.closedTrades).toBe(record.staticTrades)
    // With the gate off every fold is measured, and the stitched
    // trades are exactly the folds' OOS trades.
    for (const fold of record.folds) {
      expect(fold.oos).not.toBeNull()
      expect(fold.gate).toBe('off')
    }
    expect(record.stitched.closedTrades).toBe(
      record.folds.reduce((total, fold) => total + (fold.oos?.closedTrades ?? 0), 0),
    )
    expect(record.stitchedTrades.length).toBe(record.stitched.closedTrades)
  }, 120_000)

  it('is deterministic: completion order and pool size change nothing', async () => {
    const first = await runFixture(gateOffConfig, new InProcessExecutor(), 1)
    const second = await runFixture(gateOffConfig, new DelayedExecutor(), 4)
    expect(second.configHash).toBe(first.configHash)
    expect(second.folds.map((fold) => fold.winnerVaried)).toEqual(
      first.folds.map((fold) => fold.winnerVaried),
    )
    expect(second.folds.map((fold) => fold.trainScore)).toEqual(
      first.folds.map((fold) => fold.trainScore),
    )
    expect(second.stitchedEquity).toEqual(first.stitchedEquity)
    expect(second.stitched).toEqual(first.stitched)
    expect(second.device.poolSize).toBe(4)
  }, 180_000)

  it('slices every selection run at its fold boundary (request log)', async () => {
    const executor = new InProcessExecutor()
    await runFixture(gateOffConfig, executor)
    const counts = new Map<number, number>()
    for (const request of executor.requests) {
      counts.set(request.candles.length, (counts.get(request.candles.length) ?? 0) + 1)
    }
    // Probe (366) + static (400); per fold: 3 train runs sliced at
    // the boundary (182 / 274 / 366) and 1 winner run sliced at the
    // OOS end (274 / 366 / 400). No other window ever reaches the
    // engine, so no OOS bar can reach a selection.
    expect(counts.get(182)).toBe(3)
    expect(counts.get(274)).toBe(4)
    expect(counts.get(366)).toBe(5)
    expect(counts.get(400)).toBe(2)
    expect(executor.requests).toHaveLength(14)
    expect(executor.requests[0]?.candles.length).toBe(366)
    expect(executor.requests[0]?.inputs).toEqual({
      fastLen: 9,
      slowLen: 21,
      direction: 'Long only',
    })
  }, 120_000)

  it('cancels at a fold boundary and reports the partial coverage', async () => {
    const flag: WfoCancelFlag = { cancelled: false }
    let calls = 0
    const executor: WfoExecutor = {
      async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
        calls += 1
        // Probe + static + fold 1 (3 candidates + OOS) = 6 calls;
        // the cancel lands during fold 2 and takes effect at the
        // next fold boundary (the pool's terminate is what cuts a
        // fold mid-flight in the browser).
        if (calls >= 7) {
          flag.cancelled = true
        }
        return ok(runPineScript(request))
      },
    }
    const outcome = await runWalkForward(fixtureContext(gateOffConfig), executor, () => {}, flag)
    expect(outcome.ok).toBe(true)
    if (outcome.ok) {
      expect(outcome.value.coverage).toBe('cancelled')
      expect(outcome.value.folds).toHaveLength(2)
      expect(outcome.value.foldsTotal).toBe(3)
    }
  }, 120_000)

  it('changes the hash and the result when the cost basis changes', async () => {
    const cheap = await runFixture(gateOffConfig)
    const priceyContext: WfoRunContext = {
      ...fixtureContext({
        ...gateOffConfig,
        propertiesRef: { commission_type: 'commission.percent', commission_value: 5 },
      }),
      properties: { commission_type: 'commission.percent', commission_value: 5 },
    }
    const outcome = await runWalkForward(
      priceyContext,
      new InProcessExecutor(),
      () => {},
      neverCancelled,
    )
    expect(outcome.ok).toBe(true)
    if (outcome.ok) {
      expect(outcome.value.configHash).not.toBe(cheap.configHash)
      expect(outcome.value.stitched.netProfit).not.toBe(cheap.stitched.netProfit)
    }
  }, 180_000)
})

describe('lean run equivalence', () => {
  it('a lean run keeps trades and equity identical to a full run', () => {
    const base: PineRunRequest = {
      protocolVersion: PINE_PROTOCOL_VERSION,
      source: FIXTURE_SOURCE,
      symbol: 'BTCUSDT',
      timeframe: 'D',
      candles: fixtureCandles().slice(0, 120),
      inputs: { fastLen: 9, slowLen: 21, direction: 'Long only' },
      properties: {},
    }
    const full = runPineScript(base)
    const lean = runPineScript({ ...base, lean: true })
    expect(full.errors.filter((error) => error.severity === 'error')).toEqual([])
    expect(lean.trades).toEqual(full.trades)
    expect(lean.equity).toEqual(full.equity)
    expect(lean.series).toEqual([])
    expect(full.series.length).toBeGreaterThan(0)
  })
})

describe('wfoConfigHash', () => {
  const identity = {
    scriptSource: FIXTURE_SOURCE,
    symbol: 'BTCUSDT',
    timeframe: 'D',
    firstBarMs: START_MS,
    lastBarMs: START_MS + 399 * DAY_MS,
    barCount: 400,
  }

  it('is stable for identical configs and sensitive to the space rules', async () => {
    const first = await wfoConfigHash(fixtureConfig, identity)
    const second = await wfoConfigHash(fixtureConfig, identity)
    expect(second).toBe(first)
    const noExclusions = await wfoConfigHash({ ...fixtureConfig, exclusions: [] }, identity)
    expect(noExclusions).not.toBe(first)
    const otherProperties = await wfoConfigHash(
      { ...fixtureConfig, propertiesRef: { commission_value: 5 } },
      identity,
    )
    expect(otherProperties).not.toBe(first)
    const whitespace = await wfoConfigHash(fixtureConfig, {
      ...identity,
      scriptSource: `${FIXTURE_SOURCE}\n`,
    })
    expect(whitespace).not.toBe(first)
  })
})
