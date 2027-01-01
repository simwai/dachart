import { describe, expect, it } from 'vitest'

import { parseLayoutState } from '../packages/shared/src/layout.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { type PineTradeView } from '../packages/shared/src/pine-trade-view.interface.js'
import {
  candlesInWindow,
  filterResultToWindow,
  filterTradesToWindow,
  formatTesterRangeLabel,
  resolveTesterWindow,
  testerDataBounds,
} from '../packages/shared/src/tester-range.js'
import { type TesterRangeWindow } from '../packages/shared/src/tester-range-window.interface.js'

const HOUR = 3_600_000
const START = Date.UTC(2025, 0, 1, 0, 0)
const END = Date.UTC(2026, 11, 28, 12, 0)

function candle(time: number, close = 100): PineCandle {
  return { time, open: close, high: close, low: close, close, volume: 1 }
}

function trade(id: string, entryTimeMs: number, exitTimeMs: number, pnl = 10): PineTradeView {
  return {
    id,
    direction: 'long',
    entryTimeMs,
    entryPrice: 100,
    exitTimeMs,
    exitPrice: 110,
    qty: 1,
    pnl,
  }
}

function result(trades: readonly PineTradeView[]): PineRunResult {
  return {
    protocolVersion: 1,
    meta: { kind: 'strategy', title: 'Fixture', overlay: true },
    inputs: [],
    properties: [],
    series: [],
    fills: [],
    drawings: [],
    drawingsTotal: 0,
    drawingsCapped: false,
    tables: [],
    trades,
    openPosition: undefined,
    summary: { netProfit: 999, closedTrades: 99, winRate: 50 },
    equity: [
      { timeMs: START, equity: 10_000 },
      { timeMs: Date.UTC(2025, 2, 15), equity: 10_050 },
      { timeMs: Date.UTC(2025, 5, 1), equity: 10_100 },
      { timeMs: END, equity: 10_200 },
    ],
    errors: [],
    warnings: [],
    logs: [],
    logsTotal: 0,
    logsCapped: false,
    barsProcessed: 3,
    elapsedMs: 0,
  }
}

const BOUNDS = { startMs: START, endMs: END }
const CANDLES = [candle(START), candle(Date.UTC(2025, 5, 1)), candle(END)]

function okWindow(selection: Parameters<typeof resolveTesterWindow>[0]): TesterRangeWindow {
  const resolution = resolveTesterWindow(selection, BOUNDS)
  if (resolution.status !== 'ok') {
    throw new Error(`expected an ok resolution, got: ${resolution.message}`)
  }
  return resolution.window
}

describe('resolveTesterWindow', () => {
  it('resolves the default and an absent selection to the full window', () => {
    expect(okWindow(undefined).isFull).toBe(true)
    expect(okWindow({ preset: 'all' }).isFull).toBe(true)
  })

  it('anchors presets to the last bar, not the wall clock', () => {
    expect(okWindow({ preset: '1y' })).toEqual({
      startMs: Date.UTC(2025, 11, 28, 12, 0),
      endMs: END,
      isFull: false,
    })
    expect(okWindow({ preset: '6m' }).startMs).toBe(Date.UTC(2026, 5, 28, 12, 0))
    expect(okWindow({ preset: '3m' }).startMs).toBe(Date.UTC(2026, 8, 28, 12, 0))
    expect(okWindow({ preset: '1m' }).startMs).toBe(Date.UTC(2026, 10, 28, 12, 0))
  })

  it('resolves a custom range to the whole end day', () => {
    const window = okWindow({ preset: 'custom', from: '2025-03-01', to: '2025-03-31' })
    expect(window.startMs).toBe(Date.UTC(2025, 2, 1))
    expect(window.endMs).toBe(Date.UTC(2025, 2, 31, 23, 59, 59, 999))
  })

  it('reports a reversed or incomplete custom range as invalid', () => {
    const reversed = resolveTesterWindow(
      { preset: 'custom', from: '2025-04-01', to: '2025-03-01' },
      BOUNDS,
    )
    expect(reversed).toEqual({ status: 'invalid', message: 'Start date is after end date.' })
    const incomplete = resolveTesterWindow({ preset: 'custom', from: '2025-03-01' }, BOUNDS)
    expect(incomplete.status).toBe('invalid')
  })

  it("reads the data bounds from the run's bars", () => {
    expect(testerDataBounds(CANDLES)).toEqual(BOUNDS)
    expect(testerDataBounds([])).toBeUndefined()
    expect(testerDataBounds(undefined)).toBeUndefined()
  })
})

describe('filterResultToWindow', () => {
  const trades = [
    // Entered before the window, closed inside it: excluded whole.
    trade('before', Date.UTC(2025, 1, 15), Date.UTC(2025, 2, 10)),
    // Entered inside, closed after the window ends: counted, by entry.
    trade('inside', Date.UTC(2025, 2, 10), Date.UTC(2025, 3, 5)),
    // Entered on the custom end day itself: counted.
    trade('end-day', Date.UTC(2025, 2, 31, 15, 0), Date.UTC(2025, 3, 2)),
    // Entered after the window: excluded.
    trade('after', Date.UTC(2025, 3, 1), Date.UTC(2025, 3, 3)),
  ]
  const window = okWindow({ preset: 'custom', from: '2025-03-01', to: '2025-03-31' })

  it('counts trades by entry time alone', () => {
    expect(filterTradesToWindow(trades, window).map((entry) => entry.id)).toEqual([
      'inside',
      'end-day',
    ])
  })

  it('slices the equity curve to the window and drops the full-run summary', () => {
    const ranged = filterResultToWindow(result(trades), window)
    expect(ranged.trades.map((entry) => entry.id)).toEqual(['inside', 'end-day'])
    expect(ranged.equity).toEqual([{ timeMs: Date.UTC(2025, 2, 15), equity: 10_050 }])
    expect(ranged.summary).toBeUndefined()
  })

  it('keeps the open position only when it was entered inside the window', () => {
    const inside = filterResultToWindow(
      {
        ...result([]),
        openPosition: { size: 1, avgPrice: 100, entryTimeMs: Date.UTC(2025, 2, 10) },
      },
      window,
    )
    expect(inside.openPosition).toBeDefined()
    const before = filterResultToWindow(
      {
        ...result([]),
        openPosition: { size: 1, avgPrice: 100, entryTimeMs: Date.UTC(2025, 1, 10) },
      },
      window,
    )
    expect(before.openPosition).toBeUndefined()
  })

  it('returns the run untouched for the full window, so All reproduces the old numbers', () => {
    const run = result(trades)
    const ranged = filterResultToWindow(run, okWindow({ preset: 'all' }))
    expect(ranged).toBe(run)
    expect(ranged.trades).toBe(run.trades)
    expect(ranged.summary).toBe(run.summary)
    expect(ranged.equity).toBe(run.equity)
  })

  it("keeps the calculation's warm-up: series values at the window start are the full run's", () => {
    // A 5-bar SMA over closes 1..12, computed the way the engine
    // computes it: over the full series, never over a truncated one.
    const closes = Array.from({ length: 12 }, (_, index) => index + 1)
    const sma = closes.map((_, index) => {
      const from = Math.max(0, index - 4)
      const slice = closes.slice(from, index + 1)
      return slice.reduce((total, value) => total + value, 0) / slice.length
    })
    const candles = closes.map((close, index) => candle(START + index * HOUR, close))
    const run: PineRunResult = {
      ...result([]),
      series: [
        {
          id: 'sma',
          title: 'SMA 5',
          type: 'line',
          pane: 'sub',
          data: sma.map((value) => ({ value })),
        },
      ],
    }
    // The window starts at bar 8 (08:00): a truncated calculation
    // would have no value there at all, the full run's SMA is 7.
    const ranged = filterResultToWindow(run, {
      startMs: START + 8 * HOUR,
      endMs: END,
      isFull: false,
    })
    expect(ranged.series).toBe(run.series)
    expect(ranged.series[0]?.data[8]).toEqual({ value: 7 })
    expect(candles).toHaveLength(12)
  })

  it('slices candles for window-scoped figures', () => {
    expect(candlesInWindow(CANDLES, window)).toEqual([])
    const june = okWindow({ preset: 'custom', from: '2025-06-01', to: '2025-06-30' })
    expect(candlesInWindow(CANDLES, june)).toEqual([CANDLES[1]])
    expect(candlesInWindow(CANDLES, okWindow({ preset: 'all' }))).toBe(CANDLES)
  })
})

describe('formatTesterRangeLabel', () => {
  it('labels the full window as All with its trade count', () => {
    expect(formatTesterRangeLabel(okWindow({ preset: 'all' }), 312)).toBe('All · 312 trades')
    expect(formatTesterRangeLabel(okWindow({ preset: 'all' }), 1)).toBe('All · 1 trade')
  })

  it('labels a window with its months and trade count', () => {
    const window = okWindow({ preset: 'custom', from: '2025-03-01', to: '2026-12-31' })
    expect(formatTesterRangeLabel(window, 214)).toBe('Mar 2025 – Dec 2026 · 214 trades')
  })
})

describe('layout persistence', () => {
  it('round-trips a tester range on a study instance', () => {
    const parsed = parseLayoutState({
      panes: [
        {
          symbolId: 'BTCUSDT',
          source: 'bybit',
          timeframe: '4h',
          chartType: 'candles',
          studies: [
            {
              name: 'ACE SR Break',
              source: 'strategy()',
              testerRange: { preset: 'custom', from: '2025-03-01', to: '2025-12-31' },
            },
          ],
        },
      ],
    })
    expect(parsed?.panes[0]?.studies?.[0]?.testerRange).toEqual({
      preset: 'custom',
      from: '2025-03-01',
      to: '2025-12-31',
    })
  })

  it('rejects a malformed tester range instead of storing it', () => {
    const parsed = parseLayoutState({
      panes: [
        {
          symbolId: 'BTCUSDT',
          source: 'bybit',
          timeframe: '4h',
          chartType: 'candles',
          studies: [
            { name: 'ACE SR Break', source: 'strategy()', testerRange: { preset: 'decade' } },
          ],
        },
      ],
    })
    expect(parsed).toBeUndefined()
  })
})
