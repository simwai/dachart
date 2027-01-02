import { describe, expect, it } from 'vitest'

import { type PineInputValue } from '../packages/shared/src/pine-input-value.type.js'
import {
  wfoRunRecordSchema,
  type WfoConfig,
  type WfoDimension,
} from '../packages/shared/src/wfo.js'
import { type WfoRunRecord } from '../packages/shared/src/wfo-run-record.interface.js'
import { createSeededRng } from '../packages/shared/src/create-seeded-rng.js'
import { createWfoSearcher } from '../packages/shared/src/wfo-search.js'
import { type WfoSearcher } from '../packages/shared/src/wfo-searcher.interface.js'
import {
  encodeSearchCandidate,
  searchCandidateKey,
} from '../packages/shared/src/wfo-search-space-helpers.js'
import { type WfoSearchSpace } from '../packages/shared/src/wfo-search-space.interface.js'
import {
  axesForPreset,
  presetForAxes,
  resolveWfoAxes,
} from '../packages/shared/src/wfo-axes-helpers.js'
import { auditSearchSpace } from '../packages/shared/src/wfo-search-audit.js'

function numericSpace(xValues: number[], yValues: number[]): WfoSearchSpace {
  return {
    dimensions: [
      { inputId: 'x', kind: 'int', values: xValues },
      { inputId: 'y', kind: 'int', values: yValues },
    ],
    baseInputs: { x: xValues[0] as number, y: yValues[0] as number },
    exclusions: [],
  }
}

function drive(
  searcher: WfoSearcher,
  score: (varied: Readonly<Record<string, PineInputValue>>) => number | undefined,
): { keys: string[]; best: number | undefined } {
  const keys: string[] = []
  let best: number | undefined
  for (;;) {
    const candidate = searcher.next()
    if (candidate === undefined) {
      break
    }
    keys.push(searchCandidateKey(candidate))
    const value = score(candidate.varied)
    searcher.observe(candidate, value, 25)
    if (value !== undefined && (best === undefined || value > best)) {
      best = value
    }
  }
  return { keys, best }
}

const peakScore = (varied: Readonly<Record<string, PineInputValue>>): number => {
  const x = varied.x as number
  const y = varied.y as number
  return -((x - 7) ** 2) - (y - 13) ** 2
}

describe('seeded RNG', () => {
  it('replays the same sequence for the same seed and diverges for another', () => {
    const first = createSeededRng(42)
    const second = createSeededRng(42)
    const other = createSeededRng(7)
    const a = Array.from({ length: 8 }, () => first.nextFloat())
    const b = Array.from({ length: 8 }, () => second.nextFloat())
    const c = Array.from({ length: 8 }, () => other.nextFloat())
    expect(b).toEqual(a)
    expect(c).not.toEqual(a)
    for (const value of a) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
  })

  it('keeps integers inside the bound and gaussians finite', () => {
    const rng = createSeededRng(1)
    for (let i = 0; i < 200; i += 1) {
      const value = rng.nextInt(5)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(5)
      expect(Number.isFinite(rng.nextGaussian())).toBe(true)
    }
  })
})

describe('bayesian searcher', () => {
  const space = numericSpace(
    Array.from({ length: 21 }, (_, i) => i),
    Array.from({ length: 21 }, (_, i) => i),
  )

  it('is deterministic under a fixed seed', () => {
    const first = createWfoSearcher({ kind: 'bayesian', space, budget: 30, seed: 42 })
    const second = createWfoSearcher({ kind: 'bayesian', space, budget: 30, seed: 42 })
    const other = createWfoSearcher({ kind: 'bayesian', space, budget: 30, seed: 3 })
    expect(drive(second, peakScore).keys).toEqual(drive(first, peakScore).keys)
    expect(drive(other, peakScore).keys).not.toEqual(drive(first, peakScore).keys)
  })

  it('respects the budget exactly and never repeats a candidate', () => {
    const searcher = createWfoSearcher({ kind: 'bayesian', space, budget: 25, seed: 42 })
    const { keys } = drive(searcher, peakScore)
    expect(keys).toHaveLength(25)
    expect(new Set(keys).size).toBe(25)
    expect(searcher.evaluatedCount).toBe(25)
    expect(searcher.exhaustive).toBe(false)
  })

  it('finds the synthetic peak inside the budget', () => {
    const searcher = createWfoSearcher({ kind: 'bayesian', space, budget: 40, seed: 42 })
    const { best } = drive(searcher, peakScore)
    // The peak's score is -0; >= compares it equal to 0, where
    // Object.is-based matchers would call the found optimum a miss.
    expect(best ?? -1).toBeGreaterThanOrEqual(0)
  })

  it('measures the defaults point first', () => {
    const withDefault = numericSpace([3, 9, 15], [4, 10, 16])
    withDefault.baseInputs = { x: 9, y: 10 }
    // 3x3 = 9 points under a budget of 4: sampled, not exhaustive.
    const searcher = createWfoSearcher({ kind: 'bayesian', space: withDefault, budget: 4, seed: 5 })
    const first = searcher.next()
    expect(first?.varied).toEqual({ x: 9, y: 10 })
  })
})

describe('random searcher', () => {
  it('samples without replacement up to the budget', () => {
    const space = numericSpace(
      Array.from({ length: 10 }, (_, i) => i),
      Array.from({ length: 10 }, (_, i) => i),
    )
    const searcher = createWfoSearcher({ kind: 'random', space, budget: 30, seed: 11 })
    const { keys } = drive(searcher, peakScore)
    expect(keys).toHaveLength(30)
    expect(new Set(keys).size).toBe(30)
    expect(searcher.exhaustive).toBe(false)
  })

  it('is deterministic under a fixed seed', () => {
    const space = numericSpace(
      Array.from({ length: 10 }, (_, i) => i),
      Array.from({ length: 10 }, (_, i) => i),
    )
    const a = createWfoSearcher({ kind: 'random', space, budget: 12, seed: 9 })
    const b = createWfoSearcher({ kind: 'random', space, budget: 12, seed: 9 })
    expect(drive(b, peakScore).keys).toEqual(drive(a, peakScore).keys)
  })
})

describe('categorical dimensions', () => {
  const space: WfoSearchSpace = {
    dimensions: [
      { inputId: 'len', kind: 'int', values: [5, 10, 15, 20, 25, 30, 35, 40] },
      { inputId: 'mode', kind: 'categorical', values: ['fast', 'slow', 'mid'] },
      { inputId: 'src', kind: 'categorical', values: ['close', 'hl2', 'ohlc4'] },
    ],
    baseInputs: { len: 10, mode: 'fast', src: 'close' },
    exclusions: [],
  }
  const score = (varied: Readonly<Record<string, PineInputValue>>): number => {
    const len = varied.len as number
    const modeBonus = varied.mode === 'mid' ? 5 : 0
    const srcBonus = varied.src === 'hl2' ? 3 : 0
    return -Math.abs(len - 25) + modeBonus + srcBonus
  }

  it('only proposes listed values and encodes categoricals one-hot', () => {
    const searcher = createWfoSearcher({ kind: 'bayesian', space, budget: 30, seed: 42 })
    const seenModes = new Set<PineInputValue>()
    const seenSrcs = new Set<PineInputValue>()
    for (;;) {
      const candidate = searcher.next()
      if (candidate === undefined) {
        break
      }
      seenModes.add(candidate.varied.mode as PineInputValue)
      seenSrcs.add(candidate.varied.src as PineInputValue)
      const point = encodeSearchCandidate(space, candidate)
      // 1 numeric + 3 mode one-hot + 3 source one-hot.
      expect(point).toHaveLength(7)
      expect(point.slice(1, 4).filter((value) => value === 1)).toHaveLength(1)
      expect(point.slice(4, 7).filter((value) => value === 1)).toHaveLength(1)
      searcher.observe(candidate, score(candidate.varied), 25)
    }
    expect(seenModes.size).toBeGreaterThan(1)
    expect(seenSrcs.size).toBeGreaterThan(1)
  })

  it('converges on the categorical optimum too', () => {
    const searcher = createWfoSearcher({ kind: 'bayesian', space, budget: 40, seed: 42 })
    const { best } = drive(searcher, score)
    expect(best).toBe(8)
  })
})

describe('exhaustive fallback', () => {
  it('enumerates the whole space when it fits the budget, whatever the sampler', () => {
    const space = numericSpace([1, 2, 3], [4, 5, 6])
    for (const kind of ['bayesian', 'random'] as const) {
      const searcher = createWfoSearcher({ kind, space, budget: 60, seed: 42 })
      expect(searcher.exhaustive).toBe(true)
      const { keys } = drive(searcher, peakScore)
      expect(keys).toHaveLength(9)
      expect(new Set(keys).size).toBe(9)
    }
  })

  it('respects exclusions in the effective size', () => {
    const space: WfoSearchSpace = {
      dimensions: [
        { inputId: 'fast', kind: 'int', values: [9, 21] },
        { inputId: 'slow', kind: 'int', values: [21, 34] },
      ],
      baseInputs: { fast: 9, slow: 21 },
      exclusions: [{ inputId: 'fast', op: 'gte', otherInputId: 'slow' }],
    }
    const searcher = createWfoSearcher({ kind: 'bayesian', space, budget: 60, seed: 42 })
    expect(searcher.exhaustive).toBe(true)
    const { keys } = drive(searcher, () => 1)
    expect(keys).toHaveLength(3)
  })
})

describe('planned trial totals', () => {
  it('plans the budget for a sampler whose space exceeds it', () => {
    const space = numericSpace([1, 2, 3, 4, 5], [4, 5, 6, 7, 8])
    for (const kind of ['bayesian', 'random'] as const) {
      const searcher = createWfoSearcher({ kind, space, budget: 7, seed: 42 })
      expect(searcher.exhaustive).toBe(false)
      expect(searcher.plannedTrials).toBe(7)
    }
  })

  it('plans the space size when the space fits the budget and is enumerated whole', () => {
    const space = numericSpace([1, 2, 3], [4, 5, 6])
    for (const kind of ['bayesian', 'random', 'grid'] as const) {
      const searcher = createWfoSearcher({ kind, space, budget: 60, seed: 42 })
      expect(searcher.plannedTrials).toBe(9)
    }
  })

  it('plans the effective size under exclusions, not the raw combination count', () => {
    const space: WfoSearchSpace = {
      dimensions: [
        { inputId: 'fast', kind: 'int', values: [9, 21] },
        { inputId: 'slow', kind: 'int', values: [21, 34] },
      ],
      baseInputs: { fast: 9, slow: 21 },
      exclusions: [{ inputId: 'fast', op: 'gte', otherInputId: 'slow' }],
    }
    const searcher = createWfoSearcher({ kind: 'grid', space, budget: 60, seed: 42 })
    expect(searcher.plannedTrials).toBe(3)
  })
})

describe('axes and presets', () => {
  it('maps presets to axes and back', () => {
    expect(presetForAxes('single-window', 'bayesian')).toBe('quick')
    expect(presetForAxes('walk-forward', 'bayesian')).toBe('walk-forward-validation')
    expect(presetForAxes('walk-forward', 'grid')).toBe('custom')
    expect(presetForAxes('single-window', 'random')).toBe('custom')
    expect(axesForPreset('quick')).toEqual({ validation: 'single-window', search: 'bayesian' })
    expect(axesForPreset('walk-forward-validation')).toEqual({
      validation: 'walk-forward',
      search: 'bayesian',
    })
    expect(axesForPreset('custom')).toBeUndefined()
  })

  const baseConfig: WfoConfig = {
    mode: 'expanding',
    cadence: 'month',
    minTrainMonths: 6,
    minTrainBars: 200,
    score: 'stern',
    gate: true,
    dimensions: [{ inputId: 'x', kind: 'int', values: [1, 2] }],
    exclusions: [],
    fixedInputs: [],
    booleanPrePass: [],
    propertiesRef: {},
    tieBreakVersion: 1,
  }

  it('reads a pre-axes config as walk-forward + grid', () => {
    const axes = resolveWfoAxes(baseConfig)
    expect(axes.validation).toBe('walk-forward')
    expect(axes.search).toBe('grid')
    expect(axes.budget).toBe(60)
    expect(axes.preset).toBe('custom')
  })

  it('round-trips the axes, the curve and the exhaustive flag through the record schema', () => {
    const metrics = {
      netProfit: 0,
      netProfitPct: 0,
      grossProfit: 0,
      grossLoss: 0,
      profitFactor: null,
      closedTrades: 0,
      winRatePct: null,
      maxDrawdown: null,
      maxDrawdownPct: null,
      stern: 0,
      calmar: null,
    }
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
      config: {
        ...baseConfig,
        validation: 'single-window',
        search: 'bayesian',
        budget: 45,
        seed: 7,
        preset: 'quick',
      },
      coverage: 'complete',
      foldsTotal: 1,
      folds: [
        {
          index: 0,
          trainStartMs: 0,
          trainEndMs: 1_000,
          oosStartMs: 1_000,
          oosEndMs: 1_000,
          candidateCount: 3,
          candidatesErrored: 0,
          curve: [null, -4, 0],
          winnerInputs: { x: 1 },
          winnerVaried: { x: 1 },
          trainScore: 0,
          gate: 'off',
          oos: null,
          funding: null,
          trades: [],
          partial: false,
        },
      ],
      stitchedEquity: [{ timeMs: 0, equity: 10_000 }],
      stitchedTrades: [],
      stitched: metrics,
      staticResult: metrics,
      staticTrades: 0,
      funding: { total: null, foldsCovered: 0, foldsTotal: 0 },
      device: { poolSize: 2, probeMs: 12, wallMs: 34 },
      droppedTail: false,
      exhaustive: true,
    }
    const parsed = wfoRunRecordSchema.parse(record)
    expect(parsed).toEqual(record)
    const axes = resolveWfoAxes(parsed.config)
    expect(axes).toEqual({
      validation: 'single-window',
      search: 'bayesian',
      budget: 45,
      seed: 7,
      preset: 'quick',
    })
  })

  it('keeps a legacy record (no axes, no curve) valid', () => {
    const metrics = {
      netProfit: 0,
      netProfitPct: 0,
      grossProfit: 0,
      grossLoss: 0,
      profitFactor: null,
      closedTrades: 0,
      winRatePct: null,
      maxDrawdown: null,
      maxDrawdownPct: null,
      stern: 0,
      calmar: null,
    }
    const legacy = {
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
      config: baseConfig,
      coverage: 'complete',
      foldsTotal: 0,
      folds: [],
      stitchedEquity: [{ timeMs: 0, equity: 10_000 }],
      stitchedTrades: [],
      stitched: metrics,
      staticResult: metrics,
      staticTrades: 0,
      funding: { total: null, foldsCovered: 0, foldsTotal: 0 },
      device: { poolSize: 2, probeMs: 12, wallMs: 34 },
      droppedTail: false,
    }
    expect(wfoRunRecordSchema.safeParse(legacy).success).toBe(true)
  })
})

describe('search audit', () => {
  it('prices a sampled run at its budget, not the combination count', () => {
    const dimensions: WfoDimension[] = [
      { inputId: 'x', kind: 'int', values: Array.from({ length: 40 }, (_, i) => i) },
      { inputId: 'y', kind: 'int', values: Array.from({ length: 40 }, (_, i) => i) },
    ]
    const config: WfoConfig = {
      mode: 'expanding',
      cadence: 'month',
      minTrainMonths: 6,
      minTrainBars: 200,
      score: 'stern',
      gate: true,
      dimensions,
      exclusions: [],
      fixedInputs: [],
      booleanPrePass: [],
      propertiesRef: {},
      tieBreakVersion: 1,
      validation: 'walk-forward',
      search: 'bayesian',
      budget: 60,
      seed: 42,
      preset: 'walk-forward-validation',
    }
    const audit = auditSearchSpace(config, 3)
    expect(audit.combinations).toBe(1600)
    expect(audit.totalEvaluations).toBe(60 * 3 + 3 + 2)
    expect(audit.errors).toEqual([])
  })
})
