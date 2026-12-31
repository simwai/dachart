import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useLayoutStore } from '../apps/web/src/stores/layout-store.js'

describe('layout store updatePane', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("treats a patch with the pane's current values as no change", () => {
    const store = useLayoutStore()
    const before = store.panes
    store.updatePane(0, { chartType: 'candles' })
    store.updatePane(0, { timeframe: '1m' })
    store.updatePane(0, { symbolId: 'BTCUSDT', source: 'bybit' })
    expect(store.panes).toBe(before)
    expect(store.saveState).toBe('idle')
  })

  it('treats a scale patch that resolves to the current settings as no change', () => {
    const store = useLayoutStore()
    const before = store.panes
    // The pane stores no scale yet, so "regular" is the resolved
    // mode: selecting it in the axis menu must not emit a new pane.
    store.updatePane(0, { scale: { mode: 'regular' } })
    expect(store.panes).toBe(before)
    store.updatePane(0, { scale: { mode: 'percentage' } })
    const changed = store.panes
    expect(changed).not.toBe(before)
    store.updatePane(0, { scale: { mode: 'percentage' } })
    expect(store.panes).toBe(changed)
  })

  it('applies a renko box size patch instead of reading it as no change', () => {
    const store = useLayoutStore()
    const before = store.panes
    // _paneEquals enumerates the pane's fields: a field missing from
    // it makes its patch a silent no-op (this is the regression pin).
    store.updatePane(0, { renkoBoxSize: 100 })
    expect(store.panes).not.toBe(before)
    expect(store.panes[0]?.renkoBoxSize).toBe(100)
    const pinned = store.panes
    store.updatePane(0, { renkoBoxSize: 100 })
    expect(store.panes).toBe(pinned)
  })

  it('emits a fresh pane and schedules a save for a real change', () => {
    const store = useLayoutStore()
    const before = store.panes
    store.updatePane(0, { timeframe: '4h' })
    expect(store.panes).not.toBe(before)
    expect(store.panes[0]?.timeframe).toBe('4h')
    expect(store.saveState).toBe('saving')
  })

  it("keeps a stock pane's forced timeframe a no-op as well", () => {
    const store = useLayoutStore()
    const before = store.panes
    // Pane 1 is the default layout's stock pane: a timeframe
    // outside the ladder is forced to 1d, so asking for one lands
    // on the current value and must not emit either.
    store.updatePane(1, { timeframe: '7m' })
    expect(store.panes).toBe(before)
    expect(store.panes[1]?.timeframe).toBe('1d')
  })

  it('ignores re-activating the layout already on screen', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            data: [
              {
                id: 'layout-1',
                name: 'Default',
                state: {
                  panes: [
                    {
                      symbolId: 'BTCUSDT',
                      source: 'bybit',
                      timeframe: '1h',
                      chartType: 'candles',
                    },
                  ],
                },
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
              },
            ],
            nextCursor: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    )
    const store = useLayoutStore()
    await store.load('token')
    expect(store.activeId).toBe('layout-1')
    const before = store.panes
    store.activate('layout-1')
    expect(store.panes).toBe(before)
  })
})

describe('layout store addPane', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('appends a pane carrying the chosen symbol and returns its index', () => {
    const store = useLayoutStore()
    // The default layout starts with two panes (BTCUSDT, AAPL).
    const index = store.addPane({ symbolId: 'ETHUSDT', source: 'bybit' }, '4h')
    expect(index).toBe(2)
    expect(store.panes).toHaveLength(3)
    expect(store.panes[2]).toMatchObject({
      symbolId: 'ETHUSDT',
      source: 'bybit',
      timeframe: '4h',
      chartType: 'candles',
    })
    expect(store.saveState).toBe('saving')
  })

  it('forces the daily timeframe for a stock pane on an unserved timeframe', () => {
    const store = useLayoutStore()
    const index = store.addPane({ symbolId: 'MSFT', source: 'yahoo' }, '7m')
    expect(store.panes[index]?.timeframe).toBe('1d')
  })

  it('keeps an aggregated ladder timeframe for a stock pane', () => {
    const store = useLayoutStore()
    // 4h has no native Yahoo interval but is served by aggregation,
    // so it is a served ladder timeframe like any other.
    const index = store.addPane({ symbolId: 'MSFT', source: 'yahoo' }, '4h')
    expect(store.panes[index]?.timeframe).toBe('4h')
  })

  it('keeps a served intraday timeframe for a stock pane', () => {
    const store = useLayoutStore()
    const index = store.addPane({ symbolId: 'MSFT', source: 'yahoo' }, '15m')
    expect(store.panes[index]?.timeframe).toBe('15m')
  })

  it('keeps an intraday timeframe when a stock pane is switched to it', () => {
    const store = useLayoutStore()
    const index = store.addPane({ symbolId: 'MSFT', source: 'yahoo' })
    store.updatePane(index, { timeframe: '1m' })
    expect(store.panes[index]?.timeframe).toBe('1m')
    // And an unserved one falls back to daily instead of stranding the pane.
    store.updatePane(index, { timeframe: '7m' })
    expect(store.panes[index]?.timeframe).toBe('1d')
  })

  it('refuses to grow past the pane cap', () => {
    const store = useLayoutStore()
    store.addPane({ symbolId: 'ETHUSDT', source: 'bybit' })
    store.addPane({ symbolId: 'SOLUSDT', source: 'bybit' })
    const before = store.panes
    expect(store.addPane({ symbolId: 'XRPUSDT', source: 'bybit' })).toBe(-1)
    expect(store.panes).toBe(before)
    expect(store.panes).toHaveLength(4)
  })
})

describe('layout store study reconciliation', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('drops exact duplicate instances on load and keeps distinct configurations', () => {
    const emaSource = '//@version=5\nstrategy("EMA 50/200", overlay=true)'
    const store = useLayoutStore()
    store.loadExample({
      id: 'stacked',
      name: 'Stacked',
      note: '',
      state: {
        panes: [
          {
            symbolId: 'BTCUSDT',
            source: 'bybit',
            timeframe: '1h',
            chartType: 'candles',
            studies: [
              {
                id: 'ema-50-200-example',
                name: 'Example — EMA 50/200 Strategy',
                source: emaSource,
                inputs: {},
              },
              {
                id: 'uuid-1',
                name: 'Example — EMA 50/200 Strategy',
                source: emaSource,
                inputs: {},
              },
              {
                id: 'uuid-2',
                name: 'Example — EMA 50/200 Strategy',
                source: emaSource,
                inputs: {},
              },
              {
                id: 'uuid-3',
                name: 'Example — EMA 50/200 Strategy',
                source: emaSource,
                inputs: { fast: 10 },
              },
              {
                id: 'other',
                name: 'Other',
                source: '//@version=5\nindicator("Other")',
                inputs: {},
              },
            ],
          },
        ],
      },
    })
    const studies = store.panes[0]?.studies ?? []
    // The menu lists the layout's instances and the chart renders
    // them: after reconciliation both sets are these three -- the
    // seeded example, its different-inputs twin and the other
    // script. The two exact duplicates are gone.
    expect(studies.map((study) => study.id)).toEqual(['ema-50-200-example', 'uuid-3', 'other'])
  })
})
