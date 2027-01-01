import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { runWalkForward } from '../apps/web/src/pine/wfo-runner.js'
import { type WfoCancelFlag } from '../apps/web/src/pine/wfo-cancel-flag.interface.js'
import { type WfoExecutor } from '../apps/web/src/pine/wfo-executor.interface.js'
import { type WfoRunContext } from '../apps/web/src/pine/wfo-run-context.interface.js'
import {
  winnerDistribution,
  type WfoConfig,
  type WfoDimension,
} from '../packages/shared/src/wfo.js'
import { type WfoFoldRecord } from '../packages/shared/src/wfo-fold-record.interface.js'
import { type WfoMetricsSummary } from '../packages/shared/src/wfo-metrics-summary.interface.js'
import { type WfoRunRecord } from '../packages/shared/src/wfo-run-record.interface.js'

// The empty stability section (Simon, staging, 2027-01-01): a
// completed run whose folds were all gate-blocked showed
// "· häufigster Wert gewinnt 0% der Folds" for every dimension —
// an empty winner list and a 0% share that read as a measured
// result. The folds carried winners (winnerVaried was populated)
// but no OOS measurement (oos: null), so no fold counted toward
// the distribution. The distribution now reports `measured` per
// dimension, and the panel renders an explicit no-data line for
// a dimension with zero measured folds instead of the fake zero.

const SUMMARY: WfoMetricsSummary = {
  netProfit: 100,
  netProfitPct: 1,
  grossProfit: 300,
  grossLoss: 200,
  profitFactor: 1.5,
  closedTrades: 12,
  winRatePct: 50,
  maxDrawdown: 40,
  maxDrawdownPct: 0.4,
  stern: 10,
  calmar: 2,
}

function fold(
  index: number,
  winnerVaried: WfoFoldRecord['winnerVaried'],
  oos: WfoMetricsSummary | null,
  gate: WfoFoldRecord['gate'],
): WfoFoldRecord {
  return {
    index,
    trainStartMs: index * 1000,
    trainEndMs: index * 1000 + 400,
    oosStartMs: index * 1000 + 400,
    oosEndMs: index * 1000 + 900,
    candidateCount: 24,
    candidatesErrored: 0,
    winnerInputs: { ...winnerVaried },
    winnerVaried,
    trainScore: 5,
    gate,
    oos,
    funding: null,
    trades: [],
    partial: false,
  }
}

// The four dimensions of the run from the screenshot (Candlestick
// Trend Confirmed): two lengths, two float ratios.
const SCREENSHOT_DIMENSIONS: readonly WfoDimension[] = [
  { inputId: 'hullLen', kind: 'int', values: [34, 55, 89] },
  { inputId: 'atrLen', kind: 'int', values: [10, 14, 21] },
  { inputId: 'stopAtr', kind: 'float', values: [1.5, 2, 2.5] },
  { inputId: 'targetRatio', kind: 'float', values: [1, 1.5, 2] },
]

describe('winnerDistribution and the unmeasured run', () => {
  it('reports measured = 0 when every fold was gate-blocked (the screenshot shape)', () => {
    const folds = [
      fold(0, { hullLen: 55, atrLen: 14, stopAtr: 2, targetRatio: 1.5 }, null, 'blocked'),
      fold(1, { hullLen: 34, atrLen: 14, stopAtr: 1.5, targetRatio: 1.5 }, null, 'blocked'),
      fold(2, { hullLen: 55, atrLen: 21, stopAtr: 2, targetRatio: 2 }, null, 'blocked'),
      fold(3, { hullLen: 89, atrLen: 10, stopAtr: 2.5, targetRatio: 1 }, null, 'blocked'),
    ]
    const distribution = winnerDistribution(folds, SCREENSHOT_DIMENSIONS)
    expect(distribution.map((entry) => entry.inputId)).toEqual([
      'hullLen',
      'atrLen',
      'stopAtr',
      'targetRatio',
    ])
    for (const entry of distribution) {
      // No fold was measured, so there is no distribution: the
      // panel keys its no-data line off this count.
      expect(entry.measured).toBe(0)
      expect(entry.entries).toEqual([])
      expect(entry.modalShare).toBe(0)
    }
  })

  it('counts only the measured folds when a run mixes blocked and measured folds', () => {
    const folds = [
      fold(0, { hullLen: 55, atrLen: 14, stopAtr: 2, targetRatio: 1.5 }, SUMMARY, 'passed'),
      fold(1, { hullLen: 34, atrLen: 14, stopAtr: 1.5, targetRatio: 1.5 }, null, 'blocked'),
      fold(2, { hullLen: 55, atrLen: 21, stopAtr: 2, targetRatio: 2 }, SUMMARY, 'passed'),
      fold(3, { hullLen: 89, atrLen: 10, stopAtr: 2.5, targetRatio: 1 }, null, 'blocked'),
      fold(4, { hullLen: 34, atrLen: 14, stopAtr: 2, targetRatio: 1.5 }, SUMMARY, 'passed'),
    ]
    const distribution = winnerDistribution(folds, SCREENSHOT_DIMENSIONS)
    const byId = new Map(distribution.map((entry) => [entry.inputId, entry]))
    // hullLen winners over the 3 measured folds: 55, 55, 34.
    expect(byId.get('hullLen')).toEqual({
      inputId: 'hullLen',
      entries: [
        { value: 55, folds: 2 },
        { value: 34, folds: 1 },
      ],
      modalShare: 2 / 3,
      measured: 3,
    })
    // stopAtr is a float dimension: the winner 2 (a value from the
    // dimension's own list) matches exactly, no string detour.
    expect(byId.get('stopAtr')).toEqual({
      inputId: 'stopAtr',
      entries: [{ value: 2, folds: 3 }],
      modalShare: 1,
      measured: 3,
    })
    expect(byId.get('atrLen')?.measured).toBe(3)
    expect(byId.get('targetRatio')?.measured).toBe(3)
  })
})

// ---------------------------------------------------------------------------
// End to end through the real runner: the gate decides whether a
// fold is measured at all, and the distribution must say so.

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

class InProcessExecutor implements WfoExecutor {
  readonly requests: PineRunRequest[] = []

  async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    this.requests.push(request)
    return ok(runPineScript(request))
  }
}

const neverCancelled: WfoCancelFlag = { cancelled: false }

async function runFixture(config: WfoConfig): Promise<WfoRunRecord> {
  const context: WfoRunContext = {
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
  const outcome = await runWalkForward(context, new InProcessExecutor(), () => {}, neverCancelled)
  if (!outcome.ok) {
    throw new Error(`expected a completed run, got ${outcome.error.kind}`)
  }
  return outcome.value
}

describe('winnerDistribution on real runner records', () => {
  it('gate on and every winner failing it: no measured folds, no fake distribution', async () => {
    const record = await runFixture(fixtureConfig)
    expect(record.folds.length).toBeGreaterThan(0)
    expect(record.folds.every((entry) => entry.gate === 'blocked' && entry.oos === null)).toBe(true)
    const distribution = winnerDistribution(record.folds, record.config.dimensions)
    for (const entry of distribution) {
      expect(entry.measured).toBe(0)
      expect(entry.entries).toEqual([])
    }
  })

  it('gate off: every fold measured, the real winners and shares come back', async () => {
    const record = await runFixture({ ...fixtureConfig, gate: false })
    const distribution = winnerDistribution(record.folds, record.config.dimensions)
    for (const entry of distribution) {
      expect(entry.measured).toBe(record.folds.length)
      expect(entry.entries.length).toBeGreaterThan(0)
      expect(entry.modalShare).toBeGreaterThan(0)
    }
  })
})

// ---------------------------------------------------------------------------
// The panel's side of the contract, as a source property (the same
// pattern as wfo-panel-mount.test.ts): a dimension without a single
// measured fold renders the no-data line, never the share line.

const PANEL = readFileSync(join(process.cwd(), 'apps/web/src/components/wfo-panel.vue'), 'utf8')
const DE_TESTER = readFileSync(
  join(process.cwd(), 'apps/web/src/i18n/locales/de/tester.ts'),
  'utf8',
)
const EN_TESTER = readFileSync(
  join(process.cwd(), 'apps/web/src/i18n/locales/en/tester.ts'),
  'utf8',
)

describe('the stability section never prints a fake zero (2027-01-01)', () => {
  it('branches on the measured count before rendering the share line', () => {
    expect(PANEL).toContain('entry.measured === 0')
    expect(PANEL).toContain("t('tester.wfo.stabilityNoData'")
    expect(PANEL).toContain("t('tester.wfo.stabilityLine'")
  })

  it('carries the no-data line in both locales', () => {
    expect(DE_TESTER).toContain("stabilityNoData: '{title}: keine gemessenen Folds'")
    expect(EN_TESTER).toContain("stabilityNoData: '{title}: no measured folds'")
  })

  it('renders the line a user sees for an unmeasured dimension, in both locales', async () => {
    const { i18n } = await import('../apps/web/src/i18n')
    // The screenshot's first dimension, with the title the panel
    // resolves for it: the no-data line names the dimension and
    // states the absence, in place of the old empty "0%" line.
    i18n.global.locale.value = 'de'
    expect(i18n.global.t('tester.wfo.stabilityNoData', { title: 'Hull confirmation length' })).toBe(
      'Hull confirmation length: keine gemessenen Folds',
    )
    i18n.global.locale.value = 'en'
    expect(i18n.global.t('tester.wfo.stabilityNoData', { title: 'Hull confirmation length' })).toBe(
      'Hull confirmation length: no measured folds',
    )
  })
})
