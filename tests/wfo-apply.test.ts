import { err, ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.js'
import { type PineInputView } from '../packages/shared/src/pine-input-view.js'
import { type PineRunRequest } from '../packages/shared/src/pine-run-request.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { type WfoConfig } from '../packages/shared/src/wfo.js'
import { type WfoFoldRecord } from '../packages/shared/src/wfo-fold-record.js'
import { type WfoRunRecord } from '../packages/shared/src/wfo-run-record.js'
import { type WfoScoredCandidate } from '../packages/shared/src/wfo-scored-candidate.js'
import { runSingleWindow, runWalkForward } from '../apps/web/src/pine/wfo-runner.js'
import { type WfoCancelFlag } from '../apps/web/src/pine/wfo-cancel-flag.js'
import { type WfoExecutor } from '../apps/web/src/pine/wfo-executor.js'
import { type WfoRunContext } from '../apps/web/src/pine/wfo-run-context.js'
import { type WfoRunHooks } from '../apps/web/src/pine/wfo-run-hooks.js'
import { acquireWfoJob, activeWfoJobFor, releaseWfoJob } from '../apps/web/src/pine/wfo-active-jobs'
import {
  applyTargetForRecord,
  betterScoredCandidate,
  defaultInputsRecord,
  hasCustomInputValues,
  hasCustomOverrides,
} from '../apps/web/src/pine/wfo-apply'

// The optimiser live-apply contract (Simon, 2026-12-31): a
// single-window search applies its best set; a walk-forward run
// applies the FINAL fold's winner; a cancel applies the best set
// found so far (tracked live through the runner hooks), never
// the last trial tried; the settings reset restores the declared
// defaults; and an instance never carries two optimisation jobs.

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

const neverCancelled: WfoCancelFlag = { cancelled: false }

function scored(fastLen: number, score: number | undefined): WfoScoredCandidate {
  return {
    candidate: {
      varied: { fastLen },
      inputs: { fastLen, slowLen: 21, direction: 'Long only' },
      tuple: [fastLen],
    },
    score,
    closedTrades: 10,
    errored: false,
  }
}

describe('apply target from a finished record', () => {
  it('single-window: the search best is applied on finish', async () => {
    const config: WfoConfig = { ...baseConfig, validation: 'single-window', search: 'grid' }
    const outcome = await runSingleWindow(
      fixtureContext(config),
      new InProcessExecutor(),
      () => {},
      neverCancelled,
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) {
      return
    }
    const target = applyTargetForRecord(outcome.value)
    expect(target?.inputs).toEqual(outcome.value.folds[0]?.winnerInputs)
    expect(target?.foldIndex).toBeUndefined()
  }, 120_000)

  it('walk-forward: the FINAL fold winner is applied, labelled with its fold', async () => {
    const outcome = await runWalkForward(
      fixtureContext(baseConfig),
      new InProcessExecutor(),
      () => {},
      neverCancelled,
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) {
      return
    }
    const record = outcome.value
    const finalFold = record.folds[record.folds.length - 1]
    const target = applyTargetForRecord(record)
    expect(target?.inputs).toEqual(finalFold?.winnerInputs)
    expect(target?.foldIndex).toBe(finalFold?.index)
  }, 120_000)

  it('walk-forward: a final fold without a winner applies nothing', () => {
    const fold = (index: number, winnerInputs: WfoFoldRecord['winnerInputs']): WfoFoldRecord =>
      ({ index, winnerInputs }) as WfoFoldRecord
    const record = {
      config: { ...baseConfig, validation: 'walk-forward' },
      folds: [fold(0, { fastLen: 9 }), fold(1, null)],
    } as unknown as WfoRunRecord
    // The earlier fold HAS a winner; substituting it would apply
    // a stale regime's configuration, so the target is empty.
    expect(applyTargetForRecord(record)).toBeUndefined()
  })
})

describe('best-so-far tracking (apply on cancel)', () => {
  it('keeps the best scored candidate, not the last one tried', () => {
    let best: WfoScoredCandidate | undefined
    best = betterScoredCandidate(best, scored(9, 1.5))
    best = betterScoredCandidate(best, scored(21, -0.5))
    best = betterScoredCandidate(best, scored(34, undefined))
    expect(best?.candidate.inputs.fastLen).toBe(9)
    best = betterScoredCandidate(best, scored(55, 2.5))
    expect(best?.candidate.inputs.fastLen).toBe(55)
  })

  it('a cancelled search still yields its tracked best through the hooks', async () => {
    const config: WfoConfig = {
      ...baseConfig,
      validation: 'single-window',
      search: 'bayesian',
      budget: 3,
      seed: 42,
      preset: 'quick',
    }
    const flag: WfoCancelFlag = { cancelled: false }
    let runs = 0
    // The pool's behaviour on cancel: runs in flight fail. The
    // flag flips after the second candidate run, so the third
    // proposal's run (and the winner re-run) fail like a
    // terminated worker's would.
    const executor: WfoExecutor = {
      async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
        runs += 1
        if (flag.cancelled) {
          return err(new Error('pool stopped'))
        }
        const result = ok(runPineScript(request))
        // Probe + static precede the candidates; flip the flag
        // once two candidate runs have completed.
        if (runs >= 4) {
          flag.cancelled = true
        }
        return result
      },
    }
    let best: WfoScoredCandidate | undefined
    let trialsStarted = 0
    const hooks: WfoRunHooks = {
      onTrialStart: () => {
        trialsStarted += 1
      },
      onCandidateScored: (_foldIndex, entry) => {
        best = betterScoredCandidate(best, entry)
      },
    }
    const outcome = await runSingleWindow(fixtureContext(config), executor, () => {}, flag, hooks)
    // The run itself cannot produce a record (its winner re-run
    // died with the pool) — the panel's apply-on-cancel reads the
    // tracked best instead, and it must exist and be a candidate
    // that was actually scored before the cancel.
    expect(outcome.ok).toBe(false)
    expect(best).toBeDefined()
    expect(best?.score).toBeDefined()
    expect(trialsStarted).toBeGreaterThanOrEqual(2)
  }, 120_000)

  it('a cancel landing as the final candidate scores settles with the search best tracked', async () => {
    // The finish boundary: every candidate has been evaluated and
    // the cancel lands in the same window — the runner's next step
    // is the winner re-run, and the pool it would go to is already
    // terminated. The run must still settle (as an error the
    // panel's cancel path reads), and the tracked best-so-far must
    // be exactly the winner a finished run would have applied, so
    // the cancel applies the search's real best, not a subset's.
    const config: WfoConfig = { ...baseConfig, validation: 'single-window', search: 'grid' }
    const plain = await runSingleWindow(
      fixtureContext(config),
      new InProcessExecutor(),
      () => {},
      neverCancelled,
    )
    expect(plain.ok).toBe(true)

    const flag: WfoCancelFlag = { cancelled: false }
    const executor: WfoExecutor = {
      async run(request: PineRunRequest): Promise<Result<PineRunResult, Error>> {
        // Pool-faithful: once the cancel has landed, any run the
        // runner still issues fails the way a terminated pool's
        // would — it can never produce the winner re-run's result.
        if (flag.cancelled) {
          return err(new Error('pool stopped'))
        }
        return ok(runPineScript(request))
      },
    }
    let best: WfoScoredCandidate | undefined
    let scoredCount = 0
    const hooks: WfoRunHooks = {
      onCandidateScored: (_foldIndex, entry) => {
        best = betterScoredCandidate(best, entry)
        scoredCount += 1
        // The grid space holds exactly three candidates (the
        // exclusion drops the fourth); the cancel lands as the
        // last of them is scored.
        if (scoredCount >= 3) {
          flag.cancelled = true
        }
      },
    }
    const outcome = await runSingleWindow(fixtureContext(config), executor, () => {}, flag, hooks)
    expect(outcome.ok).toBe(false)
    expect(scoredCount).toBe(3)
    expect(best?.score).toBeDefined()
    if (plain.ok) {
      expect(best?.candidate.inputs).toEqual(plain.value.folds[0]?.winnerInputs)
    }
  }, 120_000)

  it('hooks do not change the search: same evaluations, same winner', async () => {
    const config: WfoConfig = { ...baseConfig, validation: 'single-window', search: 'grid' }
    const plainExecutor = new InProcessExecutor()
    const plain = await runSingleWindow(
      fixtureContext(config),
      plainExecutor,
      () => {},
      neverCancelled,
    )
    const hookedExecutor = new InProcessExecutor()
    let scoredCount = 0
    let startedCount = 0
    const hooked = await runSingleWindow(
      fixtureContext(config),
      hookedExecutor,
      () => {},
      neverCancelled,
      {
        onTrialStart: () => {
          startedCount += 1
        },
        onCandidateScored: () => {
          scoredCount += 1
        },
      },
    )
    expect(plain.ok && hooked.ok).toBe(true)
    expect(hookedExecutor.requests).toHaveLength(plainExecutor.requests.length)
    expect(startedCount).toBe(3)
    expect(scoredCount).toBe(3)
    if (plain.ok && hooked.ok) {
      expect(hooked.value.folds[0]?.winnerInputs).toEqual(plain.value.folds[0]?.winnerInputs)
    }
  }, 120_000)
})

describe('reset to defaults and the pre-run warning', () => {
  const views: PineInputView[] = [
    { id: 'fastLen', title: 'Fast', type: 'integer', defaultValue: 9, currentValue: 21 },
    { id: 'slowLen', title: 'Slow', type: 'integer', defaultValue: 21, currentValue: 21 },
    { id: 'src', title: 'Source', type: 'source', defaultValue: 'close', currentValue: 'open' },
  ]

  it('the defaults record restores every declared default', () => {
    expect(defaultInputsRecord(views)).toEqual({ fastLen: 9, slowLen: 21, src: 'close' })
  })

  it('custom values are detected (the warning condition); defaults are not custom', () => {
    expect(hasCustomInputValues(views)).toBe(true)
    const atDefaults = views.map((view) => ({ ...view, currentValue: view.defaultValue }))
    expect(hasCustomInputValues(atDefaults)).toBe(false)
    // A source input alone never counts as a customisation.
    const sourceOnly = atDefaults.map((view) =>
      view.id === 'src' ? { ...view, currentValue: 'open' } : view,
    )
    expect(hasCustomInputValues(sourceOnly)).toBe(false)
  })

  it('stored overrides are judged against the declared defaults', () => {
    // The engine reports a result view's current value as the
    // default even for overridden runs, so the warning reads the
    // instance's stored overrides: fastLen 21 against a declared
    // default of 9 is a customisation at risk.
    expect(hasCustomOverrides(views, { fastLen: 21 })).toBe(true)
    // An override equal to the default is a stored no-op.
    expect(hasCustomOverrides(views, { fastLen: 9, slowLen: 21 })).toBe(false)
    expect(hasCustomOverrides(views, {})).toBe(false)
    expect(hasCustomOverrides(views, undefined)).toBe(false)
    // A source override and an undeclared id are not values at risk.
    expect(hasCustomOverrides(views, { src: 'open', gone: 1 })).toBe(false)
  })
})

describe('one optimisation job per script instance', () => {
  it('a second claim on the same instance is refused and names the running job', () => {
    const first = acquireWfoJob({
      instanceKey: '0:inst-a',
      jobId: '0:inst-a#1',
      label: 'EMA · Walk-forward · Grid',
      startedAtMs: 1,
    })
    expect(first.ok).toBe(true)
    const second = acquireWfoJob({
      instanceKey: '0:inst-a',
      jobId: '0:inst-a#2',
      label: 'EMA · Single window · Bayesian',
      startedAtMs: 2,
    })
    expect(second.ok).toBe(false)
    if (!second.ok) {
      expect(second.error.label).toBe('EMA · Walk-forward · Grid')
    }
    // A different instance is unaffected.
    const other = acquireWfoJob({
      instanceKey: '0:inst-b',
      jobId: '0:inst-b#1',
      label: 'EMA · Walk-forward · Grid',
      startedAtMs: 3,
    })
    expect(other.ok).toBe(true)
    releaseWfoJob('0:inst-a#1')
    expect(activeWfoJobFor('0:inst-a')).toBeUndefined()
    const third = acquireWfoJob({
      instanceKey: '0:inst-a',
      jobId: '0:inst-a#3',
      label: 'EMA · Single window · Bayesian',
      startedAtMs: 4,
    })
    expect(third.ok).toBe(true)
    releaseWfoJob('0:inst-a#3')
    releaseWfoJob('0:inst-b#1')
  })
})
