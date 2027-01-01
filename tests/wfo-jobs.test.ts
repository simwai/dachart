import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import {
  fromStoredScoredCandidate,
  toStoredScoredCandidate,
  wfoJobProgressSchema,
  wfoJobRecordSchema,
  type WfoConfig,
} from '../packages/shared/src/wfo.js'
import { type WfoJobCheckpoint } from '../packages/shared/src/wfo-job-checkpoint.interface.js'
import { type WfoJobRecord } from '../packages/shared/src/wfo-job-record.interface.js'
import { runSingleWindow, runWalkForward } from '../apps/web/src/pine/wfo-runner.js'
import {
  activeJobConflict,
  deleteWfoJob,
  onWfoJobsChanged,
  saveWfoJob,
} from '../apps/web/src/pine/wfo-store.js'
import { type WfoCancelFlag } from '../apps/web/src/pine/wfo-cancel-flag.interface.js'
import { type WfoExecutor } from '../apps/web/src/pine/wfo-executor.interface.js'
import { type WfoPauseFlag } from '../apps/web/src/pine/wfo-pause-flag.interface.js'
import { type WfoRunContext } from '../apps/web/src/pine/wfo-run-context.interface.js'
import { type WfoRunRecord } from '../packages/shared/src/wfo-run-record.interface.js'

// The durability contract, proven on the WFO-FIX-1 fixture (same
// source, candles and space as wfo-run.test.ts): a run whose page
// dies mid-fold and a run paused at an evaluation boundary both
// finish, after resume, with the record the uninterrupted run
// produces — same winners, same curves, same stitched equity. The
// crash is simulated the way a reload actually behaves: after a
// chosen evaluation the executor simply never answers again, the
// attempt is abandoned with its promise still pending, and only
// the checkpoint (round-tripped through the storage translation,
// score undefined -> null -> undefined) crosses into the resume.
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

const gridConfig: WfoConfig = { ...baseConfig, validation: 'walk-forward', search: 'grid' }
const bayesianConfig: WfoConfig = {
  ...baseConfig,
  validation: 'walk-forward',
  search: 'bayesian',
  budget: 2,
  seed: 42,
}
const singleWindowConfig: WfoConfig = {
  ...baseConfig,
  validation: 'single-window',
  search: 'grid',
}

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

class InProcessExecutor implements WfoExecutor {
  readonly requests: PineRunRequest[] = []

  async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    this.requests.push(request)
    return ok(runPineScript(request))
  }
}

/** Answers the first `crashAfter` runs, then never answers again:
 * the reload, as the runner experiences it. */
class CrashingExecutor implements WfoExecutor {
  private answered = 0

  constructor(private readonly crashAfter: number) {}

  async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
    if (this.answered >= this.crashAfter) {
      return new Promise<Result<PineRunResult, Error>>(() => {})
    }
    this.answered += 1
    return ok(runPineScript(request))
  }
}

const neverCancelled: WfoCancelFlag = { cancelled: false }

/** What storage does to a checkpoint: JSON-shaped survival, with
 * the scored candidates' undefined scores carried as null. */
function storageRoundTrip(checkpoint: WfoJobCheckpoint): WfoJobCheckpoint {
  const stored = {
    ...checkpoint,
    currentFoldScored: checkpoint.currentFoldScored.map(toStoredScoredCandidate),
  }
  const parsed = JSON.parse(JSON.stringify(stored)) as typeof stored
  return {
    ...parsed,
    currentFoldScored: parsed.currentFoldScored.map(fromStoredScoredCandidate),
  }
}

/** The record minus the fields time legitimately owns: creation
 * time and the device timings. Everything else — winners, curves,
 * trades, stitched equity, coverage — must be bit-identical. */
function comparableRecord(record: WfoRunRecord): unknown {
  const { createdAtMs, device, ...rest } = record
  void createdAtMs
  void device
  return rest
}

async function runToCompletion(
  config: WfoConfig,
  executor: WfoExecutor,
  resume?: WfoJobCheckpoint,
): Promise<WfoRunRecord> {
  const runner = config.validation === 'single-window' ? runSingleWindow : runWalkForward
  const outcome = await runner(
    fixtureContext(config),
    executor,
    () => {},
    neverCancelled,
    undefined,
    {
      resume,
    },
  )
  if (!('ok' in outcome) || !outcome.ok) {
    throw new Error('expected a completed run')
  }
  return outcome.value
}

/** Start a run that dies mid-flight; returns its last checkpoint. */
async function crashMidRun(
  config: WfoConfig,
  crashAfter: number,
): Promise<{ checkpoints: WfoJobCheckpoint[] }> {
  const checkpoints: WfoJobCheckpoint[] = []
  const runner = config.validation === 'single-window' ? runSingleWindow : runWalkForward
  const abandoned = runner(
    fixtureContext(config),
    new CrashingExecutor(crashAfter),
    () => {},
    neverCancelled,
    undefined,
    {
      onCheckpoint: (checkpoint) => {
        checkpoints.push(checkpoint)
      },
    },
  )
  // The abandoned attempt never settles; swallow nothing (it can
  // never reject — its executor just never answers) and wait
  // until the checkpoints stop growing.
  void abandoned
  let lastCount = -1
  while (checkpoints.length !== lastCount) {
    lastCount = checkpoints.length
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  return { checkpoints }
}

describe('checkpoint / resume equivalence', () => {
  it('a grid run reloaded mid-fold finishes with the uninterrupted record', async () => {
    const baseline = await runToCompletion(gridConfig, new InProcessExecutor())
    // Run accounting for this fixture (every fold's winner is
    // gate-blocked, so no fold spends an out-of-sample run): probe
    // + static + 3 candidates per fold = 11 runs. Seven answered
    // runs put the reload inside fold 2: two of its candidates are
    // checkpointed, the third is in flight and is the only
    // fold-2 evaluation the resume redoes.
    const { checkpoints } = await crashMidRun(gridConfig, 7)
    const last = checkpoints[checkpoints.length - 1] as WfoJobCheckpoint
    expect(last.folds).toHaveLength(1)
    expect(last.currentFoldIndex).toBe(1)
    expect(last.currentFoldScored).toHaveLength(2)
    expect(last.evaluationsDone).toBe(7)

    const resumeExecutor = new InProcessExecutor()
    const resumed = await runToCompletion(gridConfig, resumeExecutor, storageRoundTrip(last))
    expect(comparableRecord(resumed)).toEqual(comparableRecord(baseline))
    // Fold 2's remaining candidate + fold 3's three.
    expect(resumeExecutor.requests).toHaveLength(4)
  }, 240_000)

  it('a Bayesian run reloaded mid-fold replays to the uninterrupted record', async () => {
    const baseline = await runToCompletion(bayesianConfig, new InProcessExecutor())
    // Probe + static + budget 2 per fold = 8 runs. Five answered
    // runs put the reload inside fold 2: its first observation is
    // checkpointed, its second is in flight.
    const { checkpoints } = await crashMidRun(bayesianConfig, 5)
    const last = checkpoints[checkpoints.length - 1] as WfoJobCheckpoint
    expect(last.folds).toHaveLength(1)
    expect(last.currentFoldIndex).toBe(1)
    expect(last.currentFoldScored).toHaveLength(1)

    const resumeExecutor = new InProcessExecutor()
    const resumed = await runToCompletion(bayesianConfig, resumeExecutor, storageRoundTrip(last))
    expect(comparableRecord(resumed)).toEqual(comparableRecord(baseline))
    // Fold 2's second observation + fold 3's two.
    expect(resumeExecutor.requests).toHaveLength(3)
  }, 240_000)

  it('a single-window run reloaded mid-search finishes with the uninterrupted record', async () => {
    const baseline = await runToCompletion(singleWindowConfig, new InProcessExecutor())
    // Probe (the static run) + two of three candidates; the third
    // is in flight at the reload.
    const { checkpoints } = await crashMidRun(singleWindowConfig, 3)
    const last = checkpoints[checkpoints.length - 1] as WfoJobCheckpoint
    expect(last.currentFoldScored).toHaveLength(2)
    expect(last.staticResult).not.toBeNull()

    const resumeExecutor = new InProcessExecutor()
    const resumed = await runToCompletion(
      singleWindowConfig,
      resumeExecutor,
      storageRoundTrip(last),
    )
    expect(comparableRecord(resumed)).toEqual(comparableRecord(baseline))
    // The remaining candidate + the winner's full re-run.
    expect(resumeExecutor.requests).toHaveLength(2)
  }, 240_000)
})

describe('checkpoint-pause', () => {
  it('pauses at the next evaluation boundary and resumes to the uninterrupted record', async () => {
    const baseline = await runToCompletion(bayesianConfig, new InProcessExecutor())
    const pauseFlag: WfoPauseFlag = { requested: false }
    let answered = 0
    const checkpoints: WfoJobCheckpoint[] = []
    const executor: WfoExecutor = {
      async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
        const result = ok(runPineScript(request))
        answered += 1
        // Probe + static + fold 1's first observation: the pause
        // is requested as that evaluation lands, so the job must
        // hold with exactly one observation checkpointed.
        if (answered === 3) {
          pauseFlag.requested = true
        }
        return result
      },
    }
    const outcome = await runWalkForward(
      fixtureContext(bayesianConfig),
      executor,
      () => {},
      neverCancelled,
      undefined,
      {
        pauseFlag,
        onCheckpoint: (checkpoint) => {
          checkpoints.push(checkpoint)
        },
      },
    )
    if ('ok' in outcome) {
      throw new Error('expected a paused outcome, got a finished run')
    }
    expect(outcome.kind).toBe('paused')
    expect(outcome.checkpoint.currentFoldIndex).toBe(0)
    expect(outcome.checkpoint.currentFoldScored).toHaveLength(1)
    expect(outcome.checkpoint.folds).toHaveLength(0)

    const resumed = await runToCompletion(
      bayesianConfig,
      new InProcessExecutor(),
      storageRoundTrip(outcome.checkpoint),
    )
    expect(comparableRecord(resumed)).toEqual(comparableRecord(baseline))
  }, 240_000)
})

describe('job store rules', () => {
  const job = (overrides: Partial<WfoJobRecord>): WfoJobRecord => ({
    jobId: 'job-a',
    configHash: 'a'.repeat(64),
    status: 'running',
    createdAtMs: 1_000,
    updatedAtMs: 1_000,
    context: {
      instanceKey: 'pane:study-1',
      source: 'strategy(...)',
      symbol: 'BTCUSDT',
      timeframe: 'D',
      appTimeframe: '1d',
      baseInputs: {},
      properties: {},
      config: baseConfig,
      initialCapital: 10_000,
      strategyTitle: 'EMA',
      dataSource: 'bybit',
      poolSize: 2,
      dataStartMs: 0,
      dataEndMs: 1_000,
      barCount: 400,
    },
    candles: [],
    ...overrides,
  })

  it('admits at most one active job per script instance', () => {
    const existing = job({})
    // A second, different job for the same instance conflicts…
    expect(activeJobConflict([existing], job({ jobId: 'job-b' }))).toBe('job-a')
    // …while the same job re-saving itself (a status update) does not.
    expect(activeJobConflict([existing], job({ status: 'paused' }))).toBeUndefined()
    // A paused job is still active: it holds the instance.
    expect(activeJobConflict([job({ status: 'paused' })], job({ jobId: 'job-b' }))).toBe('job-a')
    // A cancelled job is a wind-down, not a competitor.
    expect(
      activeJobConflict([job({ status: 'cancelled' })], job({ jobId: 'job-b' })),
    ).toBeUndefined()
    // And a cancelled candidate never conflicts at all.
    expect(
      activeJobConflict([existing], job({ jobId: 'job-b', status: 'cancelled' })),
    ).toBeUndefined()
    // A different instance is a different optimisation target.
    const other = job({
      jobId: 'job-b',
      context: { ...job({}).context, instanceKey: 'pane:study-2' },
    })
    expect(activeJobConflict([existing], other)).toBeUndefined()
  })

  it('surfaces a storage failure instead of reporting a save that never landed', async () => {
    // The test environment has no IndexedDB, so the write fails —
    // and the failure must reach the caller. A save that reports
    // success while nothing was stored is the exact defect that
    // made runs vanish on reload: the panel ran them, the store
    // had quietly refused the record (a reactive proxy from props
    // is not structured-cloneable), and nothing was durable.
    const result = await saveWfoJob(job({}))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.kind).toBe('storage-failed')
    }
  })

  it('announces job writes to subscribers until they unsubscribe', async () => {
    // Storage is unavailable in this environment, so the writes
    // fail — the announcement must fire anyway. It tells the
    // store's other readers (an already-open job overview) to
    // re-read; a subscriber that only heard about successful
    // writes would keep its mount-time snapshot exactly when a
    // write raced its read, which is how a second started job
    // stayed invisible beside the first (Simon, 2027-01-02).
    let calls = 0
    const unsubscribe = onWfoJobsChanged(() => {
      calls += 1
    })
    await saveWfoJob(job({}))
    expect(calls).toBe(1)
    await deleteWfoJob('job-a')
    expect(calls).toBe(2)
    unsubscribe()
    await deleteWfoJob('job-a')
    expect(calls).toBe(2)
  })

  it('validates a well-formed job and progress record and rejects foreign shapes', () => {
    const stored = job({})
    expect(wfoJobRecordSchema.safeParse(stored).success).toBe(true)
    expect(wfoJobRecordSchema.safeParse({ ...stored, status: 'done' }).success).toBe(false)
    expect(wfoJobRecordSchema.safeParse({ hello: 'world' }).success).toBe(false)

    const checkpoint: WfoJobCheckpoint = {
      probeMs: 12,
      staticResult: null,
      staticTrades: 0,
      evaluationsDone: 3,
      folds: [],
      segments: [{ kind: 'flat', barTimes: [1, 2] }],
      currentFoldIndex: 0,
      currentFoldStage: 'evaluating',
      currentFoldScored: [
        {
          candidate: { varied: { fastLen: 9 }, inputs: { fastLen: 9 }, tuple: [0] },
          score: null,
          closedTrades: 0,
          errored: true,
        },
      ],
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
    expect(wfoJobProgressSchema.safeParse(progress).success).toBe(true)
    expect(wfoJobProgressSchema.safeParse({ ...progress, checkpoint: {} }).success).toBe(false)
    // The storage translation round-trips: an unscored candidate's
    // undefined score is null in storage and undefined again back.
    const memoryCandidate = {
      candidate: { varied: { fastLen: 9 }, inputs: { fastLen: 9 }, tuple: [0] },
      closedTrades: 0,
      errored: true,
    }
    const storedCandidate = toStoredScoredCandidate(memoryCandidate)
    expect(storedCandidate.score).toBeNull()
    expect(fromStoredScoredCandidate(storedCandidate)).toEqual(memoryCandidate)
  })
})
