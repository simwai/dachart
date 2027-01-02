import type { IChartApi, ISeriesApi, SeriesAttachedParameter, Time } from 'lightweight-charts'
import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { type PineTradeView } from '../packages/shared/src/pine-trade-view.interface.js'
import { ScriptGraphicsPrimitive } from '../apps/web/src/pine/script-graphics-primitive.js'
import { type GraphicsItem } from '../apps/web/src/pine/graphics-item.type.js'
import { type GraphicsStore } from '../apps/web/src/pine/graphics-store.interface.js'
import { buildTradeMarkers } from '../apps/web/src/pine/trade-markers.js'

// The locked-tag rule, pinned at the renderer: a trade tag is
// centred on its own glyph's bar, always. The geometry below is the
// 2026-12-30 phone screenshot's: a 318px pane with a 72px right
// price axis and the newest trades sitting inside one axis width of
// the right edge. A series primitive's media space is the pane
// itself -- the chart library sizes the pane to the widget minus
// its axes -- so a clamp that subtracts the axis width from the
// pane width a second time drags every such tag one axis width off
// its glyph while the glyph stays at its bar. That is the split the
// screenshot showed: glyphs on the December fills, "Short" tags
// floating ~45px to their left.

const PANE_WIDTH = 318
const PANE_HEIGHT = 400
const AXIS_WIDTH = 72
const BAR_PITCH_PX = 6
const FIRST_BAR_X = 30
const BAR_MS = 4 * 3_600_000
const T0 = 1_700_000_000_000

function barX(index: number): number {
  return FIRST_BAR_X + index * BAR_PITCH_PX
}

function priceY(price: number): number {
  return (370 - price) * 2.5
}

// 45 bars; the four fixture fills sit on bars 35/37 (long) and
// 40/41 (short), all inside the right-edge zone the screenshot's
// tags were dragged out of.
function fixtureCandles(): PineCandle[] {
  const candles: PineCandle[] = []
  for (let index = 0; index < 45; index += 1) {
    candles.push({
      time: T0 + index * BAR_MS,
      open: 328,
      high: 332,
      low: 324,
      close: 328,
      volume: 1,
    })
  }
  const set = (index: number, high: number, low: number): void => {
    const candle = candles[index]
    if (candle) {
      candles[index] = { ...candle, high, low }
    }
  }
  // The anchors sit far enough apart that no two tags share a
  // slot: this test pins the horizontal lock, not the placer's
  // drop-instead-of-migrate rule for dense clusters.
  set(35, 334, 312) // long entry bar: its low anchors the entry
  set(37, 330, 322) // long exit bar: its high anchors the exit
  set(40, 344, 330) // short entry bar: its high anchors the entry
  set(41, 336, 324) // short exit bar: its low anchors the exit
  return candles
}

function fixtureResult(): PineRunResult {
  const trades: PineTradeView[] = [
    {
      id: 'long-1',
      direction: 'long',
      entryId: 'Long',
      exitId: 'Out',
      entryTimeMs: T0 + 35 * BAR_MS,
      entryPrice: 320,
      entryBarIndex: 35,
      exitTimeMs: T0 + 37 * BAR_MS,
      exitPrice: 334,
      exitBarIndex: 37,
      qty: 1,
      pnl: 10,
    },
    {
      id: 'short-1',
      direction: 'short',
      entryId: 'Short',
      exitId: 'Out',
      entryTimeMs: T0 + 40 * BAR_MS,
      entryPrice: 336,
      entryBarIndex: 40,
      exitTimeMs: T0 + 41 * BAR_MS,
      exitPrice: 322,
      exitBarIndex: 41,
      qty: 1,
      pnl: -5,
    },
  ]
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

interface PaintedPart {
  readonly kind: 'glyph' | 'tag'
  readonly centerX: number
}

// A recording canvas context: glyphs arrive as a moveTo/arc path,
// tags as a roundRect, in paint order (glyph first, then its tag).
function recordingContext(painted: PaintedPart[]): CanvasRenderingContext2D {
  let pathStartX: number | undefined
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: () => {},
    restore: () => {},
    setLineDash: () => {},
    measureText: (text: string) => ({ width: text.length * 6 }),
    beginPath: () => {
      pathStartX = undefined
    },
    moveTo: (x: number) => {
      if (pathStartX === undefined) {
        pathStartX = x
      }
    },
    lineTo: () => {},
    closePath: () => {},
    arc: (x: number) => {
      painted.push({ kind: 'glyph', centerX: x })
    },
    fill: () => {
      if (pathStartX !== undefined) {
        painted.push({ kind: 'glyph', centerX: pathStartX })
        pathStartX = undefined
      }
    },
    stroke: () => {},
    fillRect: () => {},
    roundRect: (x: number, _y: number, width: number) => {
      painted.push({ kind: 'tag', centerX: x + width / 2 })
    },
    fillText: () => {},
  }
  return ctx as unknown as CanvasRenderingContext2D
}

function drawMarkers(items: readonly GraphicsItem[]): PaintedPart[] {
  const painted: PaintedPart[] = []
  const store: GraphicsStore = { items: [...items], barTimesSec: [] }
  const primitive = new ScriptGraphicsPrimitive(store, 'top')
  const timeScale = {
    timeToCoordinate: (time: Time) => {
      const index = Math.round(((time as number) * 1000 - T0) / BAR_MS)
      return index >= 0 && index < 45 ? barX(index) : null
    },
  }
  const chart = {
    timeScale: () => timeScale,
    priceScale: (side: string) => ({ width: () => (side === 'right' ? AXIS_WIDTH : 0) }),
  }
  const series = {
    priceToCoordinate: (price: number) => priceY(price),
  }
  primitive.attached({
    chart: chart as unknown as IChartApi,
    series: series as unknown as ISeriesApi<'Candlestick'>,
    requestUpdate: () => {},
  } as SeriesAttachedParameter<Time>)
  const view = primitive.paneViews()[0]
  view?.renderer().draw({
    useMediaCoordinateSpace: (
      callback: (scope: {
        context: CanvasRenderingContext2D
        mediaSize: { width: number; height: number }
      }) => void,
    ) => {
      callback({
        context: recordingContext(painted),
        mediaSize: { width: PANE_WIDTH, height: PANE_HEIGHT },
      })
    },
  })
  return painted
}

describe('trade marker tags at the renderer', () => {
  it("centres every tag on its glyph's bar, all four fill kinds, inside the right-edge zone", () => {
    const markers = buildTradeMarkers(fixtureResult(), {
      candles: fixtureCandles(),
      showAllExitLabels: true,
    })
    expect(markers).toHaveLength(4)
    // The chart's own mapping (candle-chart's applyTradeMarkers):
    // one item per marker, glyph and tag together.
    const items: GraphicsItem[] = markers.map((marker) => ({
      kind: 'tradeMarker',
      time: Math.floor(marker.timeMs / 1000),
      price: marker.anchorPrice,
      placement: marker.placement,
      shape: marker.shape,
      color: marker.color,
      text: marker.text,
      textColor: '#ffffff',
      sizePx: 10,
    }))
    const painted = drawMarkers(items)
    const glyphs = painted.filter((part) => part.kind === 'glyph')
    const tags = painted.filter((part) => part.kind === 'tag')
    expect(glyphs).toHaveLength(4)
    expect(tags).toHaveLength(4)
    // Builder order is entry then exit per trade: long in/out on
    // bars 35/37, short in/out on bars 40/41.
    const expectedBarX = [barX(35), barX(37), barX(40), barX(41)]
    glyphs.forEach((glyph, index) => {
      expect(glyph.centerX).toBeCloseTo(expectedBarX[index] as number, 5)
    })
    tags.forEach((tag, index) => {
      expect(tag.centerX).toBeCloseTo(glyphs[index]?.centerX as number, 5)
    })
  })
})
