import { describe, expect, it } from 'vitest'

import { paneStudyInstanceSchema } from '../packages/shared/src/layout.js'
import { publishedStudySchema } from '../packages/shared/src/share.js'
import {
  wfoRunRecordSchema,
  type WfoConfig,
  type WfoResultSummary,
} from '../packages/shared/src/wfo.js'
import { type WfoRunRecord } from '../packages/shared/src/wfo-run-record.interface.js'

const config: WfoConfig = {
  mode: 'expanding',
  cadence: 'quarter',
  minTrainMonths: 6,
  minTrainBars: 200,
  score: 'stern',
  gate: true,
  dimensions: [{ inputId: 'fastLen', kind: 'int', values: [9, 21] }],
  exclusions: [{ inputId: 'fastLen', op: 'gte', otherInputId: 'slowLen' }],
  fixedInputs: [{ id: 'direction', value: 'Long only', reason: 'categorical-fixed' }],
  booleanPrePass: [],
  propertiesRef: { initial_capital: 10_000 },
  tieBreakVersion: 1,
}

const summary: WfoResultSummary = {
  configHash: 'a'.repeat(64),
  createdAtMs: 1_767_000_000_000,
  foldsMeasured: 3,
  foldsTotal: 3,
  coverage: 'complete',
  stitchedNetProfitPct: 1.23,
  stitchedStern: 0.5,
  stitchedCalmar: null,
}

describe('layout persistence of the WFO fields', () => {
  it('round-trips wfoConfig and wfoResultSummary on a study instance', () => {
    const parsed = paneStudyInstanceSchema.parse({
      id: 'study-1',
      name: 'EMA',
      source: 'strategy(...)',
      wfoConfig: config,
      wfoResultSummary: summary,
    })
    expect(parsed.wfoConfig).toEqual(config)
    expect(parsed.wfoResultSummary).toEqual(summary)
  })

  it('keeps pre-WFO instances valid (both fields optional)', () => {
    const parsed = paneStudyInstanceSchema.parse({
      id: 'study-1',
      name: 'EMA',
      source: 'strategy(...)',
    })
    expect(parsed.wfoConfig).toBeUndefined()
    expect(parsed.wfoResultSummary).toBeUndefined()
  })

  it('rejects a rolling-mode config until Phase 2 exists', () => {
    const parsed = paneStudyInstanceSchema.safeParse({
      id: 'study-1',
      name: 'EMA',
      source: 'strategy(...)',
      wfoConfig: { ...config, mode: 'rolling' },
    })
    expect(parsed.success).toBe(false)
  })
})

describe('share snapshot carriage', () => {
  it('carries config and summary but has no field for a fold record', () => {
    const parsed = publishedStudySchema.parse({
      instanceId: 'study-1',
      name: 'EMA',
      wfoConfig: config,
      wfoResultSummary: summary,
      inputs: [],
      series: [],
      fills: [],
      drawings: [],
      tables: [],
      trades: [],
      candles: [],
    })
    expect(parsed.wfoConfig).toEqual(config)
    expect(parsed.wfoResultSummary).toEqual(summary)
    expect(Object.keys(parsed)).not.toContain('folds')
  })
})

describe('stored run records', () => {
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
    config,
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

  it('validates a well-formed record and rejects foreign shapes', () => {
    expect(wfoRunRecordSchema.safeParse(record).success).toBe(true)
    expect(wfoRunRecordSchema.safeParse({ ...record, configHash: 42 }).success).toBe(false)
    expect(wfoRunRecordSchema.safeParse({ hello: 'world' }).success).toBe(false)
  })
})
