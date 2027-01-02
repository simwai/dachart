import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineDrawingView } from '../packages/shared/src/pine-drawing-view.interface.js'
import { type PineOpenPositionView } from '../packages/shared/src/pine-open-position-view.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { type PineTradeView } from '../packages/shared/src/pine-trade-view.interface.js'
import { buildTradeMarkers, compactExitLabel } from '../apps/web/src/pine/trade-markers.js'

function trade(overrides: Partial<PineTradeView> = {}): PineTradeView {
  return {
    id: 't-1',
    direction: 'long',
    entryTimeMs: 1_000,
    entryPrice: 100,
    exitTimeMs: 2_000,
    exitPrice: 110,
    qty: 1,
    pnl: 10,
    ...overrides,
  }
}

function bar(time: number, high: number, low: number, close: number): PineCandle {
  return { time, open: close, high, low, close, volume: 1 }
}

// Bars with real ranges: the glyphs anchor to these bars' extremes,
// so the expectations below name the extremes directly.
const CANDLES: readonly PineCandle[] = [
  bar(1_000, 112, 95, 100),
  bar(2_000, 118, 104, 110),
  bar(3_000, 126, 113, 120),
]

function labelDrawing(bar: number, text: string): PineDrawingView {
  return { id: `label-${bar}`, kind: 'label', bar, props: { x: bar, text } }
}

function result(
  trades: readonly PineTradeView[],
  openPosition?: PineOpenPositionView,
  kind: 'strategy' | 'study' = 'strategy',
  drawings: readonly PineDrawingView[] = [],
): PineRunResult {
  return {
    protocolVersion: 1,
    meta: { kind, title: 'Fixture', overlay: true },
    inputs: [],
    properties: [],
    series: [],
    fills: [],
    drawings,
    drawingsTotal: 0,
    drawingsCapped: false,
    tables: [],
    trades,
    openPosition,
    summary: undefined,
    equity: [],
    errors: [],
    warnings: [],
    logs: [],
    logsTotal: 0,
    logsCapped: false,
    barsProcessed: 0,
    elapsedMs: 0,
  }
}

describe('buildTradeMarkers', () => {
  it('marks nothing for a non-strategy run', () => {
    expect(buildTradeMarkers(result([trade()], undefined, 'study'))).toEqual([])
  })

  it("sits a long entry as an up arrow under its bar's low, naming the entry", () => {
    const [entry] = buildTradeMarkers(result([trade({ entryId: 'Breakout' })]), {
      candles: CANDLES,
    })
    expect(entry).toMatchObject({
      timeMs: 1_000,
      anchorPrice: 95,
      placement: 'below',
      shape: 'arrowUp',
      color: '#68df99',
      text: 'Breakout',
    })
  })

  it("marks a long exit as a mint circle above its bar's high, on the side opposite its entry, with its glyph untagged by default", () => {
    const [, exit] = buildTradeMarkers(result([trade({ pnl: 25.5 })]), {
      candles: CANDLES,
    })
    expect(exit).toMatchObject({
      timeMs: 2_000,
      anchorPrice: 118,
      placement: 'above',
      shape: 'circle',
      color: '#abedc6',
      text: '',
    })
  })

  it('names the long exit again, with the close and its P&L, when the instance opts its labels in', () => {
    const [, exit] = buildTradeMarkers(result([trade({ pnl: 25.5 })]), {
      candles: CANDLES,
      showAllExitLabels: true,
    })
    expect(exit).toMatchObject({ shape: 'circle', text: 'Close Long (+25.50)' })
  })

  it('uses the exit id when the strategy names one, and signs a losing P&L', () => {
    const [, exit] = buildTradeMarkers(result([trade({ exitId: 'Stop Loss', pnl: -40 })]), {
      candles: CANDLES,
      showAllExitLabels: true,
    })
    expect(exit).toMatchObject({ shape: 'circle', text: 'Stop Loss (-40.00)' })
  })

  it('leaves the long exit untagged by default, while its entry keeps its tag', () => {
    const [entry, exit] = buildTradeMarkers(result([trade({ entryId: 'Breakout', pnl: 25.5 })]), {
      candles: CANDLES,
    })
    expect(entry?.text).toBe('Breakout')
    expect(exit?.text).toBe('')
    expect(exit?.shape).toBe('circle')
  })

  // The exit tags are one family (Simon, 2027-01-02): the old
  // per-side gate tagged the short exit by default and only ever
  // cleared the long tags, so a "remove labels" press left the
  // short tags on the chart as orphans. By default BOTH sides are
  // untagged; opted in, BOTH sides are tagged — a clear is always
  // complete, glyphs and entry tags unaffected.
  it('leaves BOTH exit tags off by default, in the same run', () => {
    const markers = buildTradeMarkers(
      result([
        trade({ id: 'long-1', pnl: 25.5 }),
        trade({
          id: 'short-1',
          direction: 'short',
          entryTimeMs: 2_000,
          exitTimeMs: 3_000,
          pnl: -5,
        }),
      ]),
      { candles: CANDLES },
    )
    const exits = markers.filter((marker) => marker.shape === 'circle')
    expect(exits.map((marker) => marker.text)).toEqual(['', ''])
    // The glyphs themselves stay, and so do the entry tags.
    expect(exits).toHaveLength(2)
    const entries = markers.filter((marker) => marker.shape !== 'circle')
    expect(entries.every((marker) => marker.text !== '')).toBe(true)
  })

  it('tags BOTH exits when the instance opts the family in', () => {
    const markers = buildTradeMarkers(
      result([
        trade({ id: 'long-1', pnl: 25.5 }),
        trade({
          id: 'short-1',
          direction: 'short',
          entryTimeMs: 2_000,
          exitTimeMs: 3_000,
          pnl: -5,
        }),
      ]),
      { candles: CANDLES, showAllExitLabels: true },
    )
    const exits = markers.filter((marker) => marker.shape === 'circle')
    expect(exits.map((marker) => marker.text)).toEqual([
      'Close Long (+25.50)',
      'Close Short (-5.00)',
    ])
  })

  it("compacts the engine's verbose close name", () => {
    const [, exit] = buildTradeMarkers(
      result([trade({ exitId: 'Close entry(s) order Short', direction: 'short', pnl: 143.36 })]),
      { candles: CANDLES, showAllExitLabels: true },
    )
    expect(exit?.text).toBe('Close Short (+143.36)')
  })

  it('mirrors the sides, anchors and colours for a short trade', () => {
    const [entry, exit] = buildTradeMarkers(result([trade({ direction: 'short', pnl: -5 })]), {
      candles: CANDLES,
      showAllExitLabels: true,
    })
    expect(entry).toMatchObject({
      anchorPrice: 112,
      placement: 'above',
      shape: 'arrowDown',
      color: '#ef922e',
    })
    expect(exit).toMatchObject({
      anchorPrice: 104,
      placement: 'below',
      shape: 'circle',
      color: '#f2a654',
      text: 'Close Short (-5.00)',
    })
  })

  it("anchors to the fill price when the run's bars are not supplied", () => {
    const [entry, exit] = buildTradeMarkers(result([trade()]))
    expect(entry?.anchorPrice).toBe(100)
    expect(exit?.anchorPrice).toBe(110)
  })

  it('keeps the glyph at its bar on a steep move, where a long smoothed anchor would lag far behind', () => {
    // 250 bars ramping 100 -> 2590: an SMA-200 of the closes at the
    // last bar sits near the middle of the ramp, hundreds of points
    // under the bar itself -- the displacement Simon kept seeing.
    const ramp: PineCandle[] = Array.from({ length: 250 }, (_, index) => {
      const close = 100 + index * 10
      return bar((index + 1) * 1_000, close + 4, close - 4, close)
    })
    const lastBar = ramp[ramp.length - 1]
    if (lastBar === undefined) {
      throw new Error('ramp fixture is empty')
    }
    const sma200 = ramp.slice(-200).reduce((sum, candle) => sum + candle.close, 0) / 200
    expect(lastBar.low - sma200).toBeGreaterThan(500)
    const [entry] = buildTradeMarkers(
      result([trade({ entryTimeMs: lastBar.time, exitTimeMs: lastBar.time })]),
      { candles: ramp },
    )
    expect(entry).toMatchObject({
      timeMs: lastBar.time,
      anchorPrice: lastBar.low,
      placement: 'below',
      shape: 'arrowUp',
    })
  })

  it("separates a reversal's exit from the next entry on the same bar", () => {
    const markers = buildTradeMarkers(
      result([
        trade({ id: 'a', entryTimeMs: 1_000, exitTimeMs: 2_000, pnl: 10 }),
        trade({
          id: 'b',
          direction: 'short',
          entryTimeMs: 2_000,
          exitTimeMs: 3_000,
          pnl: -2,
        }),
      ]),
      { candles: CANDLES },
    )
    const onSharedBar = markers.filter((marker) => marker.timeMs === 2_000)
    expect(onSharedBar).toHaveLength(2)
    const [exit, entry] = onSharedBar
    expect(exit).toMatchObject({
      shape: 'circle',
      placement: 'above',
      anchorPrice: 118,
      text: '',
    })
    expect(entry).toMatchObject({
      shape: 'arrowDown',
      placement: 'above',
      anchorPrice: 118,
      text: 'Entry',
    })
    expect(exit?.shape).not.toBe(entry?.shape)
    expect(exit?.color).not.toBe(entry?.color)
    expect(exit?.text).not.toBe(entry?.text)
  })

  it('labels every entry and exit of a several-hundred-trade run, with no cap', () => {
    const trades: PineTradeView[] = Array.from({ length: 400 }, (_, index) =>
      trade({
        id: `t-${index}`,
        direction: index % 2 === 0 ? 'long' : 'short',
        entryTimeMs: (index * 2 + 1) * 1_000,
        exitTimeMs: (index * 2 + 2) * 1_000,
        pnl: index - 200,
      }),
    )
    const markers = buildTradeMarkers(result(trades, { size: 1, avgPrice: 100, entryTimeMs: 1 }), {
      showAllExitLabels: true,
    })
    expect(markers).toHaveLength(400 * 2 + 1)
    expect(markers.every((marker) => marker.text.length > 0)).toBe(true)
  })

  it('caps nothing by default either: a several-hundred-trade run still marks every long exit glyph, only untagged', () => {
    const trades: PineTradeView[] = Array.from({ length: 400 }, (_, index) =>
      trade({
        id: `t-${index}`,
        direction: 'long',
        entryTimeMs: (index * 2 + 1) * 1_000,
        exitTimeMs: (index * 2 + 2) * 1_000,
        pnl: index - 200,
      }),
    )
    const markers = buildTradeMarkers(result(trades))
    expect(markers).toHaveLength(400 * 2)
    const exits = markers.filter((marker) => marker.shape === 'circle')
    expect(exits).toHaveLength(400)
    expect(exits.every((marker) => marker.text === '')).toBe(true)
  })

  it('drops the entry tag when the script names the entry with its own label', () => {
    const [entry, exit] = buildTradeMarkers(
      result([trade({ entryId: 'Long' })], undefined, 'strategy', [labelDrawing(0, 'LONG ACE')]),
      { candles: CANDLES },
    )
    expect(entry).toMatchObject({ shape: 'arrowUp', color: '#68df99', text: '' })
    expect(exit?.shape).toBe('circle')
  })

  it("drops the short entry tag for the script's own short label", () => {
    const [entry] = buildTradeMarkers(
      result([trade({ direction: 'short', entryId: 'Short' })], undefined, 'strategy', [
        labelDrawing(0, 'SHORT ACE'),
      ]),
      { candles: CANDLES },
    )
    expect(entry).toMatchObject({ shape: 'arrowDown', text: '' })
  })

  it("keeps the entry tag when the script's label at the entry bar says something else", () => {
    const [entry] = buildTradeMarkers(
      result([trade({ entryId: 'Long' })], undefined, 'strategy', [
        labelDrawing(0, 'Breakout zone'),
      ]),
      { candles: CANDLES },
    )
    expect(entry?.text).toBe('Long')
  })

  it('keeps the entry tag when the script names an entry on a different bar', () => {
    const [entry] = buildTradeMarkers(
      result([trade({ entryId: 'Long' })], undefined, 'strategy', [labelDrawing(1, 'LONG ACE')]),
      { candles: CANDLES },
    )
    expect(entry?.text).toBe('Long')
  })

  it("keeps the open position's entry marker as an arrow at its bar's extreme", () => {
    const markers = buildTradeMarkers(
      result([], { size: -0.5, avgPrice: 100, entryTimeMs: 2_000 }),
      { candles: CANDLES },
    )
    expect(markers).toEqual([
      expect.objectContaining({
        timeMs: 2_000,
        anchorPrice: 118,
        placement: 'above',
        shape: 'arrowDown',
        text: 'Open',
      }),
    ])
  })
})

describe('compactExitLabel', () => {
  it("shortens the engine's generated close name to side only", () => {
    expect(compactExitLabel('Close entry(s) order Long', 'long')).toBe('Close Long')
    expect(compactExitLabel('Close entry(s) order Short', 'short')).toBe('Close Short')
  })

  it("shortens the engine's whole-position close name to the trade's side", () => {
    expect(compactExitLabel('Close position order', 'long')).toBe('Close Long')
    expect(compactExitLabel('Close position order', 'short')).toBe('Close Short')
  })

  it('shortens an entry close named by a custom entry id', () => {
    expect(compactExitLabel('Close entry(s) order Buy', 'long')).toBe('Close Long')
  })

  it("keeps a script's own exit name untouched", () => {
    expect(compactExitLabel('Stop Loss', 'long')).toBe('Stop Loss')
    expect(compactExitLabel('TP1', 'short')).toBe('TP1')
  })

  it("falls back to the side's close name when the exit is unnamed", () => {
    expect(compactExitLabel(undefined, 'long')).toBe('Close Long')
    expect(compactExitLabel(undefined, 'short')).toBe('Close Short')
  })
})
