import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import {
  wfoJobProgressSchema,
  type WfoConfig,
  type WfoJobCheckpoint,
} from '../packages/shared/src/wfo.js'
import { runSingleWindow, runWalkForward } from '../apps/web/src/pine/wfo-runner.js'
import { type WfoCancelFlag } from '../apps/web/src/pine/wfo-cancel-flag.interface.js'
import { type WfoExecutor } from '../apps/web/src/pine/wfo-executor.interface.js'
import { type WfoProgress } from '../apps/web/src/pine/wfo-progress.interface.js'
import { type WfoRunContext } from '../apps/web/src/pine/wfo-run-context.interface.js'

// Trial progress (Simon's complaint, 2027-01-01): a running job
// showed folds and evaluation counts but never where the current
// search stood — no "Trial X of Y". These tests pin where the
// total comes from per search mode: a sampler's configured
// budget, the enumerated candidate count for a grid, and the
// space size (not the budget) when a sampler's space fits inside
// its budget and is enumerated whole. Same EMA fixture family as
// wfo-search-run.test.ts: fast {9, 21} × slow {21, 34} with
// fast >= slow excluded leaves exactly three candidates.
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
  async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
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

function trialEntries(progress: readonly WfoProgress[]): WfoProgress[] {
  return progress.filter((entry) => entry.foldTrials !== undefined)
}

describe('trial progress totals', () => {
  it('reports the configured budget as the total for a sampled search', async () => {
    const config: WfoConfig = {
      ...baseConfig,
      validation: 'single-window',
      search: 'bayesian',
      budget: 2,
      seed: 42,
      preset: 'quick',
    }
    const progress: WfoProgress[] = []
    const outcome = await runSingleWindow(
      fixtureContext(config),
      new InProcessExecutor(),
      (entry) => progress.push(entry),
      neverCancelled,
    )
    expect(outcome.ok).toBe(true)
    const trials = trialEntries(progress)
    expect(trials.length).toBeGreaterThan(0)
    for (const entry of trials) {
      expect(entry.foldTrialsTotal).toBe(2)
    }
    expect(trials.map((entry) => entry.foldTrials)).toEqual([1, 2])
    // The phases before the search carry no trial readout at all.
    for (const entry of progress) {
      if (entry.phase === 'probe' || entry.phase === 'static') {
        expect(entry.foldTrials).toBeUndefined()
        expect(entry.foldTrialsTotal).toBeUndefined()
      }
    }
  })

  it('reports the space size, not the budget, when the sampler enumerates the space whole', async () => {
    const config: WfoConfig = {
      ...baseConfig,
      validation: 'single-window',
      search: 'bayesian',
      budget: 60,
      seed: 42,
      preset: 'quick',
    }
    const progress: WfoProgress[] = []
    const outcome = await runSingleWindow(
      fixtureContext(config),
      new InProcessExecutor(),
      (entry) => progress.push(entry),
      neverCancelled,
    )
    expect(outcome.ok).toBe(true)
    const trials = trialEntries(progress)
    expect(trials.length).toBeGreaterThan(0)
    for (const entry of trials) {
      expect(entry.foldTrialsTotal).toBe(3)
    }
    expect(trials[trials.length - 1]?.foldTrials).toBe(3)
  })

  it('reports the candidate count as the total for a grid walk-forward, per fold', async () => {
    const progress: WfoProgress[] = []
    const outcome = await runWalkForward(
      fixtureContext(baseConfig),
      new InProcessExecutor(),
      (entry) => progress.push(entry),
      neverCancelled,
    )
    expect(outcome.ok).toBe(true)
    const trials = trialEntries(progress)
    expect(trials.length).toBeGreaterThan(0)
    for (const entry of trials) {
      expect(entry.foldTrialsTotal).toBe(3)
      expect(entry.foldTrials).toBeGreaterThanOrEqual(1)
      expect(entry.foldTrials).toBeLessThanOrEqual(3)
    }
    // Every measured fold ends on a full count.
    expect(trials[trials.length - 1]?.foldTrials).toBe(3)
  })
})

describe('trial readout in the job progress sidecar', () => {
  const checkpoint: WfoJobCheckpoint = {
    probeMs: 12,
    staticResult: null,
    staticTrades: 0,
    evaluationsDone: 3,
    folds: [],
    segments: [{ kind: 'flat', barTimes: [1, 2] }],
    currentFoldIndex: 0,
    currentFoldStage: 'evaluating',
    currentFoldScored: [],
    currentFoldExhaustive: false,
    runExhaustive: false,
  }
  const progress = {
    jobId: 'job-a',
    updatedAtMs: 2_000,
    elapsedMs: 30_000,
    foldsCompleted: 0,
    foldsTotal: 3,
    candidatesCompleted: 3,
    candidatesTotal: 14,
    bestScore: null,
    checkpoint,
  }

  it('validates a sidecar carrying the trial readout', () => {
    const parsed = wfoJobProgressSchema.safeParse({
      ...progress,
      foldTrials: 5,
      foldTrialsTotal: 80,
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.foldTrials).toBe(5)
      expect(parsed.data.foldTrialsTotal).toBe(80)
    }
  })

  it('still validates a legacy sidecar written before the readout existed', () => {
    expect(wfoJobProgressSchema.safeParse(progress).success).toBe(true)
    expect(
      wfoJobProgressSchema.safeParse({ ...progress, foldTrials: null, foldTrialsTotal: null })
        .success,
    ).toBe(true)
  })

  it('rejects a trial readout of the wrong shape', () => {
    expect(wfoJobProgressSchema.safeParse({ ...progress, foldTrials: 'five' }).success).toBe(false)
  })
})

// The rendering contract, pinned as source properties the way
// wfo-panel-mount.test.ts pins the mount contract: the running
// view and the job list both carry the "Trial X of Y" readout
// and a bar, fed by the live progress in the panel and by the
// progress sidecar in the job rows.
const PANEL = readFileSync(join(process.cwd(), 'apps/web/src/components/wfo-panel.vue'), 'utf8')
const SESSIONS = readFileSync(join(process.cwd(), 'apps/web/src/pine/wfo-job-sessions.ts'), 'utf8')
const JOBS_COLUMN = readFileSync(
  join(process.cwd(), 'apps/web/src/components/optimiser-jobs-column.vue'),
  'utf8',
)

describe('trial readout rendering', () => {
  it('shows Trial X of Y and a trial bar in the one live detail, inside the jobs list', () => {
    // Since the one-jobs-view restructure (Simon, 2027-01-02) the
    // running view has no progress block of its own below the
    // list: the trial readout and its bar render inline in the
    // executing job's list entry, fed by the panel's live detail.
    expect(PANEL).not.toContain('data-testid="wfo-progress"')
    expect(PANEL).not.toContain('data-testid="wfo-progress-trial-bar"')
    expect(PANEL).toContain(':live="_liveDetail"')
    expect(JOBS_COLUMN).toContain('data-testid="optimiser-live-detail"')
    expect(JOBS_COLUMN).toContain('data-testid="optimiser-live-trial-bar"')
    expect(JOBS_COLUMN).toContain('const progress = props.live?.progress')
    expect(JOBS_COLUMN).toContain('done: progress.foldTrials')
    // The sidecar the job rows read is written from the same
    // live progress, trial fields included — by the execution,
    // which lives in the sessions module since the per-instance
    // session refactor (2027-01-01).
    expect(SESSIONS).toContain('foldTrials: lastProgress?.foldTrials ?? null')
    expect(SESSIONS).toContain('foldTrialsTotal: lastProgress?.foldTrialsTotal ?? null')
  })

  it('shows Trial X of Y and a trial bar on the job rows', () => {
    expect(JOBS_COLUMN).toContain('data-testid="optimiser-job-trial-bar"')
    expect(JOBS_COLUMN).toContain('tester.wfo.trialOfTotal')
    expect(JOBS_COLUMN).toContain('tester.wfo.trialOnly')
    expect(JOBS_COLUMN).toContain('entry.progress?.foldTrials')
    expect(JOBS_COLUMN).toContain('entry.progress?.foldTrialsTotal')
  })
})
