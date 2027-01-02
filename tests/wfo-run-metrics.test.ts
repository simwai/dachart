import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { withRunMetrics } from '../packages/shared/src/run-metrics.js'
import { computeStrategyMetrics } from '../packages/shared/src/strategy-metrics-helpers.js'
import { filterResultToWindow } from '../packages/shared/src/tester-range.js'
import { type StrategyMetrics } from '../packages/shared/src/strategy-metrics.interface.js'
import { type WfoConfig } from '../packages/shared/src/wfo.js'

import { runBooleanPair } from '../apps/web/src/pine/wfo-runner.js'
import { type WfoExecutor } from '../apps/web/src/pine/wfo-executor.interface.js'
import { type WfoRunContext } from '../apps/web/src/pine/wfo-run-context.interface.js'

// Worker-side scoring (2027-01-02): the walk-forward runner used
// to recompute every trial's strategy metrics on the UI thread
// from the result the pool returned — over a full-length equity
// curve per trial, that was the chunk of main-thread blocking
// between trials the launch post described. The worker now scores
// its own run when the request names a metrics timeframe, and the
// runner reads the attachment. These tests pin the three halves
// of that contract.

const CANDLES: PineCandle[] = [
  { time: 1_700_000_000_000, open: 100, high: 101, low: 99, close: 100, volume: 10 },
  { time: 1_700_086_400_000, open: 100, high: 102, low: 100, close: 101, volume: 10 },
  { time: 1_700_172_800_000, open: 101, high: 103, low: 100, close: 102, volume: 10 },
]

function resultWithTrades(): PineRunResult {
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
    trades: [
      {
        id: 't1',
        direction: 'long',
        entryTimeMs: CANDLES[0]?.time as number,
        entryPrice: 100,
        exitTimeMs: CANDLES[1]?.time as number,
        exitPrice: 101,
        qty: 1,
        pnl: 50,
      },
      {
        id: 't2',
        direction: 'long',
        entryTimeMs: CANDLES[1]?.time as number,
        entryPrice: 101,
        exitTimeMs: CANDLES[2]?.time as number,
        exitPrice: 102,
        qty: 1,
        pnl: -20,
      },
    ],
    openPosition: undefined,
    summary: undefined,
    equity: [
      { timeMs: CANDLES[0]?.time as number, equity: 10_000 },
      { timeMs: CANDLES[1]?.time as number, equity: 10_050 },
      { timeMs: CANDLES[2]?.time as number, equity: 10_030 },
    ],
    errors: [],
    warnings: [],
    logs: [],
    logsTotal: 0,
    logsCapped: false,
    barsProcessed: 3,
    elapsedMs: 1,
  }
}

function request(metricsTimeframe?: string): PineRunRequest {
  return {
    protocolVersion: PINE_PROTOCOL_VERSION,
    source: '//@version=5\nstrategy("x")',
    symbol: 'BTCUSDT',
    timeframe: 'D',
    candles: CANDLES,
    inputs: {},
    lean: true,
    ...(metricsTimeframe !== undefined ? { metricsTimeframe } : {}),
  }
}

describe('withRunMetrics', () => {
  it('attaches the metrics the UI thread would have computed, when the request asks', () => {
    const result = resultWithTrades()
    const attached = withRunMetrics(request('1d'), result)
    expect(attached).not.toBe(result)
    expect(attached.metrics).toEqual(
      computeStrategyMetrics(result, { timeframe: '1d', candles: CANDLES }),
    )
  })

  it('returns the result untouched when no metrics timeframe was named', () => {
    const result = resultWithTrades()
    expect(withRunMetrics(request(), result)).toBe(result)
  })
})

describe('windowed results', () => {
  it('filterResultToWindow drops worker-attached metrics: they describe the unwindowed run', () => {
    const attached = withRunMetrics(request('1d'), resultWithTrades())
    expect(attached.metrics).toBeDefined()
    const windowed = filterResultToWindow(attached, {
      startMs: CANDLES[1]?.time as number,
      endMs: CANDLES[2]?.time as number,
      isFull: false,
    })
    expect(windowed.metrics).toBeUndefined()
  })
})

const config: WfoConfig = {
  mode: 'expanding',
  cadence: 'month',
  minTrainMonths: 6,
  minTrainBars: 100,
  score: 'stern',
  gate: true,
  dimensions: [],
  exclusions: [],
  fixedInputs: [],
  booleanPrePass: [],
  propertiesRef: {},
  tieBreakVersion: 1,
  validation: 'single-window',
  search: 'grid',
  budget: 10,
  seed: 1,
  preset: 'quick',
}

function context(): WfoRunContext {
  return {
    source: '//@version=5\nstrategy("x")',
    symbol: 'BTCUSDT',
    timeframe: 'D',
    appTimeframe: '1d',
    candles: CANDLES,
    baseInputs: { flag: true },
    properties: {},
    config,
    initialCapital: 10_000,
    strategyTitle: 'Fixture',
    dataSource: 'bybit',
    poolSize: 1,
  }
}

describe('the runner scores from the attachment', () => {
  it('a boolean pair reads the worker-attached scores instead of recomputing them', async () => {
    // The attached metrics deliberately disagree with what the
    // result's own trades would compute: if the runner recomputed
    // on the UI thread (the pre-2027-01-02 behaviour), the pair
    // would report the recomputed scores and this test fails.
    const attachedMetrics = (sternScore: number): StrategyMetrics => ({
      ...computeStrategyMetrics(resultWithTrades(), { timeframe: '1d', candles: CANDLES }),
      sternScore,
      totalTrades: 7,
    })
    const executor: WfoExecutor = {
      run: (runRequest: PineRunRequest): Promise<Result<PineRunResult, Error>> => {
        const on = runRequest.inputs['flag'] === true
        return Promise.resolve(
          ok({ ...resultWithTrades(), metrics: attachedMetrics(on ? 3.5 : -1.25) }),
        )
      },
    }
    const pair = await runBooleanPair(context(), executor, 'flag')
    expect(pair).toEqual({ onScore: 3.5, offScore: -1.25, delta: 4.75 })
  })

  it('the runner asks the worker to score: every request carries the metrics timeframe', async () => {
    const seen: PineRunRequest[] = []
    const executor: WfoExecutor = {
      run: (runRequest: PineRunRequest): Promise<Result<PineRunResult, Error>> => {
        seen.push(runRequest)
        return Promise.resolve(ok(resultWithTrades()))
      },
    }
    await runBooleanPair(context(), executor, 'flag')
    expect(seen.length).toBe(2)
    for (const runRequest of seen) {
      expect(runRequest.metricsTimeframe).toBe('1d')
    }
  })
})
