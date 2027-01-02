import { describe, expect, it } from 'vitest'

import { layoutStateSchema } from '../packages/shared/src/layout.js'
import { PINE_PROTOCOL_VERSION } from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { shareViewSchema } from '../packages/shared/src/share.js'
import {
  effectivePropertyViews,
  filterPropertyOverrides,
  propertyOverridesFromDraft,
  testerPropertiesSchema,
  validatePropertyValue,
} from '../packages/shared/src/tester-properties.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'

const SCRIPT = `//@version=6
strategy("Properties probe", overlay=true, initial_capital=10000, default_qty_type=strategy.fixed, default_qty_value=1, commission_type=strategy.commission.percent, commission_value=0, slippage=0)
if bar_index == 1
    strategy.entry("Long", strategy.long)
if bar_index == 4
    strategy.close("Long")
plot(close)
`

function candles(count: number): PineCandle[] {
  return Array.from({ length: count }, (_, index) => {
    const close = 100 + index
    return {
      time: 1_700_000_000 + index * 86_400,
      open: close,
      high: close + 1,
      low: close - 1,
      close,
      volume: 1000,
    }
  })
}

function run(properties?: Record<string, number | string>): ReturnType<typeof runPineScript> {
  return runPineScript({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source: SCRIPT,
    symbol: 'BTCUSDT',
    timeframe: 'D',
    candles: candles(8),
    inputs: {},
    ...(properties !== undefined ? { properties } : {}),
  })
}

describe('tester properties end to end', () => {
  it("untouched defaults reproduce today's numbers exactly", () => {
    const plain = run()
    const explicit = run({})
    expect(plain.errors).toEqual([])
    // elapsedMs is a wall-clock reading, not part of the result.
    expect({ ...explicit, elapsedMs: 0 }).toEqual({ ...plain, elapsedMs: 0 })
    expect(plain.trades).toHaveLength(1)
    // Entry fills at bar 2 open (102), exit at bar 5 open (105), qty 1.
    expect(plain.trades[0]?.pnl).toBe(3)
    expect(plain.summary?.netProfit).toBe(3)
    const capital = plain.properties.find((view) => view.key === 'initial_capital')
    expect(capital?.current).toBe(10_000)
    expect(capital?.declared).toBe(10_000)
  }, 120_000)

  it('a dialog-set commission and slippage change the result vs 0/0', () => {
    const zero = run()
    const costly = run({ commission_value: 0.1, slippage: 2 })
    expect(costly.errors).toEqual([])
    const zeroTrade = zero.trades[0]
    const costlyTrade = costly.trades[0]
    expect(zeroTrade).toBeDefined()
    expect(costlyTrade).toBeDefined()
    // Slippage moves both fills against the trader.
    expect(costlyTrade?.entryPrice).toBeGreaterThan(zeroTrade?.entryPrice ?? 0)
    expect(costlyTrade?.exitPrice).toBeLessThan(zeroTrade?.exitPrice ?? Infinity)
    expect(costlyTrade?.pnl ?? 0).toBeLessThan(zeroTrade?.pnl ?? 0)
    expect(costly.summary?.netProfit ?? 0).toBeLessThan(zero.summary?.netProfit ?? 0)
    const commission = costly.properties.find((view) => view.key === 'commission_value')
    expect(commission?.current).toBe(0.1)
    expect(commission?.declared).toBe(0)
    const slippage = costly.properties.find((view) => view.key === 'slippage')
    expect(slippage?.current).toBe(2)
  }, 120_000)

  it('an initial-capital override shows in the effective view, declared untouched', () => {
    const result = run({ initial_capital: 50_000 })
    expect(result.errors).toEqual([])
    const capital = result.properties.find((view) => view.key === 'initial_capital')
    expect(capital?.current).toBe(50_000)
    expect(capital?.declared).toBe(10_000)
    // Fixed quantity 1: the trade itself is unchanged, only the base moved.
    expect(result.summary?.netProfit).toBe(3)
  })
}, 120_000)

describe('property override hygiene', () => {
  it('drops unknown keys and out-of-bounds values before they reach the engine', () => {
    const result = run()
    const filtered = filterPropertyOverrides(
      {
        initial_capital: 25_000,
        not_a_property: 1,
        slippage: -5,
        commission_type: 'commission.cash_per_order',
      },
      result.properties,
    )
    expect(filtered).toEqual({
      initial_capital: 25_000,
      commission_type: 'commission.cash_per_order',
    })
  }, 120_000)

  it('effective views fold overrides over the declared values', () => {
    const result = run()
    const views = effectivePropertyViews(result.properties, { slippage: 3 })
    expect(views.find((view) => view.key === 'slippage')?.current).toBe(3)
    expect(views.find((view) => view.key === 'slippage')?.declared).toBe(0)
  }, 120_000)

  it('draft diffing only keeps values that differ from the declaration', () => {
    const result = run()
    const draft: Record<string, number | string> = {}
    for (const view of result.properties) {
      draft[view.key] = view.current
    }
    expect(propertyOverridesFromDraft(result.properties, draft)).toEqual({})
    draft['slippage'] = 4
    expect(propertyOverridesFromDraft(result.properties, draft)).toEqual({ slippage: 4 })
  }, 120_000)

  it('validates dialog values against the specced bounds', () => {
    expect(validatePropertyValue('initial_capital', 0, {})).toBeDefined()
    expect(validatePropertyValue('initial_capital', 1e12, {})).toBeUndefined()
    expect(validatePropertyValue('initial_capital', 2e12, {})).toBe('tooLarge')
    expect(validatePropertyValue('slippage', 10_000, {})).toBeUndefined()
    expect(validatePropertyValue('slippage', 10_001, {})).toBe('tooLarge')
    expect(validatePropertyValue('slippage', 1.5, {})).toBe('integer')
    expect(validatePropertyValue('pyramiding', 1_000, {})).toBeUndefined()
    expect(
      validatePropertyValue('commission_value', 100, { commission_type: 'commission.percent' }),
    ).toBeUndefined()
    expect(
      validatePropertyValue('commission_value', 100.5, { commission_type: 'commission.percent' }),
    ).toBe('tooLarge')
    expect(validatePropertyValue('commission_type', 'commission.percent', {})).toBeUndefined()
    expect(validatePropertyValue('commission_type', 'bogus', {})).toBeDefined()
  }, 120_000)

  it('the shared schema rejects out-of-bounds values at the boundary and strips unknown keys', () => {
    expect(testerPropertiesSchema.safeParse({ slippage: -1 }).success).toBe(false)
    expect(testerPropertiesSchema.safeParse({ initial_capital: 0 }).success).toBe(false)
    const stripped = testerPropertiesSchema.safeParse({ bogus: 1 })
    expect(stripped.success).toBe(true)
    if (stripped.success) {
      expect(stripped.data).toEqual({})
    }
    expect(testerPropertiesSchema.safeParse({ slippage: 2 }).success).toBe(true)
  })
}, 120_000)

describe('tester properties persistence', () => {
  const baseLayout = {
    panes: [
      {
        symbolId: 'BTCUSDT',
        source: 'bybit',
        timeframe: '1d',
        chartType: 'candles',
        studies: [
          {
            id: 's1',
            name: 'Strategy',
            source: 'strategy source',
            scriptId: 'script-1',
            inputs: {},
            testerRange: { preset: 'all' },
            testerProperties: { initial_capital: 50_000, slippage: 2 },
          },
        ],
      },
    ],
  }

  it('round-trips through the layout schema next to testerRange', () => {
    const parsed = layoutStateSchema.safeParse(baseLayout)
    expect(parsed.success).toBe(true)
    if (!parsed.success) {
      return
    }
    const study = parsed.data.panes[0]?.studies?.[0]
    expect(study?.testerProperties).toEqual({ initial_capital: 50_000, slippage: 2 })
    expect(study?.testerRange).toEqual({ preset: 'all' })
  }, 120_000)

  it('rejects an out-of-bounds persisted value instead of applying it', () => {
    const bad = structuredClone(baseLayout)
    const study = bad.panes[0]?.studies[0]
    if (study !== undefined) {
      study.testerProperties = { slippage: 99_999 }
    }
    expect(layoutStateSchema.safeParse(bad).success).toBe(false)
  }, 120_000)

  it('round-trips through the published share schema', () => {
    const published = {
      layoutName: 'Shared',
      publishedAt: '2026-12-29T00:00:00.000Z',
      drawings: [],
      panes: [
        {
          symbolId: 'BTCUSDT',
          source: 'bybit',
          timeframe: '1d',
          chartType: 'candles',
          studies: [
            {
              instanceId: 's1',
              name: 'Strategy',
              inputs: [],
              series: [],
              fills: [],
              drawings: [],
              tables: [],
              trades: [],
              candles: [],
              testerProperties: { commission_value: 0.05 },
              properties: [],
            },
          ],
        },
      ],
    }
    const parsed = shareViewSchema.safeParse(published)
    expect(parsed.success).toBe(true)
    if (!parsed.success) {
      return
    }
    expect(parsed.data.panes[0]?.studies[0]?.testerProperties).toEqual({ commission_value: 0.05 })
  })
})
