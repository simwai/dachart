import { describe, expect, it } from 'vitest'

import { wfoRunRecordSchema, type WfoConfig } from '../packages/shared/src/wfo.js'
import { type WfoMetricsSummary } from '../packages/shared/src/wfo-metrics-summary.interface.js'
import { type WfoRunRecord } from '../packages/shared/src/wfo-run-record.interface.js'
import { type WfoScoredCandidate } from '../packages/shared/src/wfo-scored-candidate.interface.js'
import { reconstructTrialInputs, toPersistedTrials } from '../apps/web/src/pine/wfo-trial-retention'

const metrics: WfoMetricsSummary = {
  netProfit: 120,
  netProfitPct: 1.2,
  grossProfit: 300,
  grossLoss: -180,
  profitFactor: 1.67,
  closedTrades: 24,
  winRatePct: 58,
  maxDrawdown: -40,
  maxDrawdownPct: -0.4,
  stern: 42,
  calmar: 1.1,
}

function scored(
  varied: Record<string, number>,
  score: number,
  tuple: number[],
): WfoScoredCandidate {
  return {
    candidate: { varied, inputs: { base: 1, ...varied }, tuple },
    score,
    closedTrades: metrics.closedTrades,
    errored: false,
    metrics,
  }
}

describe('trial retention', () => {
  it('carries metrics on a scored trial and null for an errored one', () => {
    const errored: WfoScoredCandidate = {
      candidate: { varied: { fast: 9 }, inputs: { fast: 9 }, tuple: [0] },
      score: undefined,
      closedTrades: 0,
      errored: true,
      metrics: null,
    }
    const persisted = toPersistedTrials([scored({ fast: 9 }, 3, [0]), errored])
    expect(persisted.truncated).toBe(false)
    expect(persisted.trials[0]?.metrics).toEqual(metrics)
    expect(persisted.trials[0]?.score).toBe(3)
    expect(persisted.trials[1]?.metrics).toBeNull()
    expect(persisted.trials[1]?.score).toBeNull()
  })

  it('reconstructs a non-winner trial full inputs equal to the original candidate inputs', () => {
    const base = { base: 1, fast: 5 }
    const candidate = scored({ fast: 21 }, 7, [1])
    const persisted = toPersistedTrials([candidate])
    const trial = persisted.trials[0]
    expect(trial).toBeDefined()
    expect(trial === undefined ? undefined : reconstructTrialInputs(base, trial)).toEqual(
      candidate.candidate.inputs,
    )
  })

  it('stores only the top 100 by score plus the truncated flag above 2500 trials', () => {
    const many: WfoScoredCandidate[] = []
    for (let i = 0; i < 2600; i += 1) {
      many.push(scored({ fast: i }, i, [i]))
    }
    const persisted = toPersistedTrials(many)
    expect(persisted.truncated).toBe(true)
    expect(persisted.trials).toHaveLength(100)
    expect(persisted.trials[0]?.score).toBe(2599)
    expect(persisted.trials[99]?.score).toBe(2500)
  })

  it('round-trips a stored record with trials through JSON and the record schema', () => {
    const config: WfoConfig = {
      mode: 'expanding',
      cadence: 'quarter',
      minTrainMonths: 6,
      minTrainBars: 200,
      score: 'stern',
      gate: true,
      dimensions: [{ inputId: 'fast', kind: 'int', values: [9, 21] }],
      exclusions: [],
      fixedInputs: [],
      booleanPrePass: [],
      propertiesRef: { initial_capital: 10_000 },
      tieBreakVersion: 1,
    }
    const persisted = toPersistedTrials([scored({ fast: 9 }, 3, [0]), scored({ fast: 21 }, 7, [1])])
    const record: WfoRunRecord = {
      configHash: 'b'.repeat(64),
      createdAtMs: 1_767_000_000_000,
      strategyTitle: 'EMA',
      scriptSourceHash: 'c'.repeat(64),
      symbol: 'BTCUSDT',
      timeframe: 'D',
      dataSource: 'bybit',
      dataStartMs: 0,
      dataEndMs: 1_000,
      barCount: 400,
      config,
      baseInputs: { base: 1, fast: 5 },
      coverage: 'complete',
      foldsTotal: 1,
      folds: [
        {
          index: 0,
          trainStartMs: 0,
          trainEndMs: 500,
          oosStartMs: 500,
          oosEndMs: 1_000,
          candidateCount: 2,
          candidatesErrored: 0,
          winnerInputs: { base: 1, fast: 21 },
          winnerVaried: { fast: 21 },
          trainScore: 7,
          gate: 'off',
          oos: null,
          funding: null,
          trades: [],
          partial: false,
          trials: persisted.trials,
        },
      ],
      stitchedEquity: [],
      stitchedTrades: [],
      stitched: metrics,
      staticResult: metrics,
      staticTrades: 0,
      funding: { total: null, foldsCovered: 0, foldsTotal: 1 },
      device: { poolSize: 1, probeMs: 1, wallMs: 1 },
      droppedTail: false,
    }
    const revived = JSON.parse(JSON.stringify(record)) as unknown
    const parsed = wfoRunRecordSchema.safeParse(revived)
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      const loaded = parsed.data as unknown as WfoRunRecord
      expect(loaded.baseInputs).toEqual({ base: 1, fast: 5 })
      expect(loaded.folds[0]?.trials).toHaveLength(2)
      expect(loaded.folds[0]?.trials?.[1]?.metrics?.profitFactor).toBe(1.67)
      const trial = loaded.folds[0]?.trials?.[0]
      expect(trial).toBeDefined()
      expect(
        trial === undefined ? undefined : reconstructTrialInputs(loaded.baseInputs ?? {}, trial),
      ).toEqual({ base: 1, fast: 9 })
    }
  })
})
