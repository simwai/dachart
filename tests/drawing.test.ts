// Expected pixels are exact, not approximate: drawings are anchors,
// never pixels, so a pan round-trip must return identical pixels.
import { describe, expect, it } from 'vitest'

import {
  buildDrawingRenderItems,
  channelLinePriceAt,
  channelOffsetForPoint,
  distanceBetweenSegments,
  fibLevelPrices,
  hitTestDrawingItems,
  hitTestDrawingItemsAlongSegment,
  MAX_BRUSH_POINTS,
  parseDrawingSet,
  snapAnchorToOHLC,
  type Drawing,
} from '../packages/shared/src/drawing.js'
import { type DrawingView } from '../packages/shared/src/drawing-view.interface.js'
import { type SnapCandle } from '../packages/shared/src/snap-candle.interface.js'

const T0 = 1_699_996_400 // epoch seconds; view origin
const A1_MS = 1_699_996_760_000 // T0 + 360 s
const A2_MS = 1_700_003_600_000 // T0 + 7200 s

/** Exact-arithmetic view: scale factors are powers of two, so every
 *  expected pixel below is an exactly representable float. */
function makeView(panSec = 0, showFibLabels = false): DrawingView {
  return {
    timeToX: (sec) => (sec - T0 - panSec) / 4,
    priceToY: (price) => (200 - price) * 2,
    width: 800,
    height: 400,
    showFibLabels,
  }
}

const TRENDLINE: Drawing = {
  id: 'd1',
  paneIndex: 0,
  kind: 'trendline',
  anchors: [
    { timeMs: A1_MS, price: 100 },
    { timeMs: A2_MS, price: 110 },
  ],
  color: '#9a8ac6',
}

describe('parseDrawingSet', () => {
  it('round-trips a set through JSON deep-equal (full float precision)', () => {
    const set = {
      drawings: [
        TRENDLINE,
        {
          id: 'd2',
          paneIndex: 3,
          kind: 'fib',
          anchors: [
            { timeMs: A1_MS, price: 0.1 + 0.2 },
            { timeMs: A2_MS, price: 123.456789012345 },
          ],
          color: '#5ca89d',
        },
      ],
    }
    const parsed = parseDrawingSet(JSON.parse(JSON.stringify(set)) as unknown)
    expect(parsed).toEqual(set)
  })

  it('rejects malformed drawings and oversize sets', () => {
    expect(parseDrawingSet({ drawings: [{ ...TRENDLINE, kind: 'ellipse' }] })).toBeUndefined()
    expect(
      parseDrawingSet({
        drawings: [{ ...TRENDLINE, anchors: [TRENDLINE.anchors[0]] }],
      }),
    ).toBeUndefined()
    expect(parseDrawingSet({ drawings: [{ ...TRENDLINE, paneIndex: 4 }] })).toBeUndefined()
    expect(parseDrawingSet({ drawings: [{ ...TRENDLINE, color: 'violet' }] })).toBeUndefined()
    expect(parseDrawingSet({ drawings: [{ ...TRENDLINE }, { ...TRENDLINE }] })).toBeUndefined() // duplicate id
    const oversize = {
      drawings: Array.from({ length: 501 }, (_, i) => ({ ...TRENDLINE, id: `d${i}` })),
    }
    expect(parseDrawingSet(oversize)).toBeUndefined()
    expect(parseDrawingSet({ drawings: [] })).toEqual({ drawings: [] })
  })
})

describe('snapAnchorToOHLC (magnet)', () => {
  const candles: SnapCandle[] = [
    { timeMs: A1_MS, open: 100.25, high: 101.5, low: 99.75, close: 100.5 },
  ]

  it("returns the candle's own float exactly (strict identity)", () => {
    const snapped = snapAnchorToOHLC({ timeMs: A1_MS, price: 99.9 }, candles)
    expect(snapped.price).toBe(candles[0]?.low)
    const snappedHigh = snapAnchorToOHLC({ timeMs: A1_MS, price: 101.4 }, candles)
    expect(snappedHigh.price).toBe(candles[0]?.high)
  })

  it('passes anchors through unchanged when no candle matches the time', () => {
    const anchor = { timeMs: A2_MS, price: 42 }
    expect(snapAnchorToOHLC(anchor, candles)).toBe(anchor)
  })
})

describe('fibLevelPrices', () => {
  it('computes the seven retracement levels between the anchors', () => {
    const fib: Drawing = {
      ...TRENDLINE,
      kind: 'fib',
      anchors: [
        { timeMs: A1_MS, price: 100 },
        { timeMs: A2_MS, price: 200 },
      ],
    }
    const prices = fibLevelPrices(fib)
    expect(prices).toHaveLength(7)
    expect(prices[0]).toBe(100)
    expect(prices[3]).toBe(150)
    expect(prices[6]).toBe(200)
    expect(prices[1]).toBeCloseTo(123.6, 10)
    expect(prices[4]).toBeCloseTo(161.8, 10)
  })
})

describe('buildDrawingRenderItems precision (spike acceptance)', () => {
  it('places a trendline at exactly the expected pixels', () => {
    const items = buildDrawingRenderItems([TRENDLINE], makeView(), undefined)
    expect(items).toHaveLength(1)
    const segment = items[0]
    if (segment?.kind !== 'segment') {
      throw new Error('expected a segment')
    }
    // (1699996760 - 1699996400) / 4 = 90; (200 - 100) * 2 = 200
    expect(segment.x1).toBe(90)
    expect(segment.y1).toBe(200)
    // (1700003600 - 1699996400) / 4 = 1800; (200 - 110) * 2 = 180
    expect(segment.x2).toBe(1800)
    expect(segment.y2).toBe(180)
  })

  it('survives a pan round-trip with zero drift', () => {
    const before = buildDrawingRenderItems([TRENDLINE], makeView(), undefined)
    const panned = buildDrawingRenderItems([TRENDLINE], makeView(40), undefined)
    const restored = buildDrawingRenderItems([TRENDLINE], makeView(), undefined)
    const a = before[0]
    const b = panned[0]
    if (a?.kind !== 'segment' || b?.kind !== 'segment') {
      throw new Error('expected segments')
    }
    // A 40 s pan at 4 s/px moves the anchor by exactly 10 px.
    expect(b.x1 - a.x1).toBe(-10)
    expect(restored).toEqual(before)
  })

  it('extends a ray to the viewport edge', () => {
    const ray: Drawing = {
      ...TRENDLINE,
      kind: 'ray',
      anchors: [
        { timeMs: A1_MS, price: 100 },
        { timeMs: A1_MS + 400_000, price: 100 },
      ],
    }
    const items = buildDrawingRenderItems([ray], makeView(), undefined)
    const segment = items[0]
    if (segment?.kind !== 'segment') {
      throw new Error('expected a segment')
    }
    expect(segment.y2).toBe(segment.y1)
    expect(segment.x2).toBe(800 + 64) // width + cull margin
  })

  it('emits handles only for the selected drawing', () => {
    const items = buildDrawingRenderItems([TRENDLINE], makeView(), 'd1')
    const handles = items.filter((item) => item.kind === 'handle')
    expect(handles).toHaveLength(2)
    const plain = buildDrawingRenderItems([TRENDLINE], makeView(), undefined)
    expect(plain.some((item) => item.kind === 'handle')).toBe(false)
  })
})

describe('viewport culling and fib label LOD at 500 drawings', () => {
  function spreadDrawings(): Drawing[] {
    // 500 trendlines, one per hour starting at T0; the view shows the
    // first ~3200 s (800 px * 4 s/px), so only the first few are visible.
    return Array.from({ length: 500 }, (_, i) => ({
      id: `s${i}`,
      paneIndex: 0,
      kind: 'trendline' as const,
      anchors: [
        { timeMs: (T0 + i * 3600) * 1000, price: 100 },
        { timeMs: (T0 + i * 3600 + 1800) * 1000, price: 110 },
      ],
      color: '#9a8ac6',
    }))
  }

  it('culls off-viewport drawings out of 500', () => {
    const items = buildDrawingRenderItems(spreadDrawings(), makeView(), undefined)
    // Visible window plus the 64 px margin covers anchors up to second
    // (T0 + (800+64)*4) = T0 + 3456 s: drawings 0 only (drawing 1 starts
    // at T0 + 3600 s, x = 900 > 864).
    expect(items).toHaveLength(1)
    expect(items[0]?.drawingId).toBe('s0')
  })

  it('renders all 500 when all are in view, fast', () => {
    const wide: DrawingView = {
      timeToX: (sec) => (sec - T0) / 4096,
      priceToY: (price) => (200 - price) * 2,
      width: 800,
      height: 400,
      showFibLabels: false,
    }
    const started = performance.now()
    const items = buildDrawingRenderItems(spreadDrawings(), wide, undefined)
    const elapsed = performance.now() - started
    expect(items).toHaveLength(500)
    // Generous bound: the projection itself must never be the bottleneck.
    expect(elapsed).toBeLessThan(100)
  })

  it('draws fib labels only under the LOD flag', () => {
    const fib: Drawing = { ...TRENDLINE, kind: 'fib' }
    const without = buildDrawingRenderItems([fib], makeView(0, false), undefined)
    expect(without.filter((item) => item.kind === 'segment')).toHaveLength(7)
    expect(without.some((item) => item.kind === 'fib-label')).toBe(false)
    const withLabels = buildDrawingRenderItems([fib], makeView(0, true), undefined)
    expect(withLabels.filter((item) => item.kind === 'fib-label')).toHaveLength(7)
  })
})

describe('hitTestDrawingItems', () => {
  const items = buildDrawingRenderItems([TRENDLINE], makeView(), 'd1')

  it('grabs a handle before the body', () => {
    const hit = hitTestDrawingItems(items, 90, 200)
    expect(hit).toEqual({ drawingId: 'd1', part: 'anchor-0' })
  })

  it('hits the body near the segment and misses far away', () => {
    // Midpoint of the segment is (945, 190); 3 px above it still hits.
    expect(hitTestDrawingItems(items, 945, 187)?.part).toBe('body')
    expect(hitTestDrawingItems(items, 945, 100)).toBeUndefined()
  })
})

const BRUSH: Drawing = {
  id: 'b1',
  paneIndex: 0,
  kind: 'brush',
  anchors: [
    { timeMs: A1_MS, price: 100 },
    { timeMs: A2_MS, price: 110 },
  ],
  points: [
    { timeMs: A1_MS, price: 100 },
    { timeMs: (A1_MS + A2_MS) / 2, price: 105 },
    { timeMs: A2_MS, price: 110 },
  ],
  color: '#9a8ac6',
}

describe('brush drawings', () => {
  it('round-trips through the set parser with its points intact', () => {
    const parsed = parseDrawingSet(JSON.parse(JSON.stringify({ drawings: [BRUSH] })) as unknown)
    expect(parsed?.drawings[0]).toEqual(BRUSH)
  })

  it('rejects a brush without points instead of degrading it to a line', () => {
    const parsed = parseDrawingSet({ drawings: [{ ...BRUSH, points: undefined }] })
    expect(parsed).toBeUndefined()
  })

  it('rejects a brush past the point cap', () => {
    const points = Array.from({ length: MAX_BRUSH_POINTS + 1 }, (_, index) => ({
      timeMs: A1_MS + index * 1000,
      price: 100,
    }))
    const parsed = parseDrawingSet({ drawings: [{ ...BRUSH, points }] })
    expect(parsed).toBeUndefined()
  })

  it('renders one body segment per point pair and handles only at the ends', () => {
    const items = buildDrawingRenderItems([BRUSH], makeView(), 'b1')
    expect(items.filter((item) => item.kind === 'segment')).toHaveLength(2)
    expect(items.filter((item) => item.kind === 'handle')).toHaveLength(2)
    const unselected = buildDrawingRenderItems([BRUSH], makeView(), undefined)
    expect(unselected.filter((item) => item.kind === 'handle')).toHaveLength(0)
  })

  it('is hit by the point test on a middle segment', () => {
    const items = buildDrawingRenderItems([BRUSH], makeView(), undefined)
    // First segment runs (90, 200) -> (945, 190); its midpoint is (517.5, 195).
    expect(hitTestDrawingItems(items, 517.5, 195)?.drawingId).toBe('b1')
  })
})

describe('distanceBetweenSegments', () => {
  it('is zero for crossing segments and exact for parallel ones', () => {
    expect(distanceBetweenSegments(0, 0, 10, 10, 0, 10, 10, 0)).toBe(0)
    expect(distanceBetweenSegments(0, 0, 10, 0, 0, 4, 10, 4)).toBe(4)
  })

  it('reduces degenerate segments to point distances', () => {
    expect(distanceBetweenSegments(5, 3, 5, 3, 0, 0, 10, 0)).toBe(3)
    expect(distanceBetweenSegments(0, 0, 0, 0, 3, 4, 3, 4)).toBe(5)
  })
})

describe('hitTestDrawingItemsAlongSegment (eraser wipe)', () => {
  const items = buildDrawingRenderItems([TRENDLINE], makeView(), undefined)

  it('hits a drawing the path crosses between two far-apart samples', () => {
    // Both endpoints sit ~90 px from the line; only the segment
    // between them crosses it. Point sampling would miss entirely.
    expect(hitTestDrawingItemsAlongSegment(items, 940, 100, 950, 280)).toEqual(['d1'])
  })

  it('hits on a plain tap (degenerate path) and misses a distant path', () => {
    expect(hitTestDrawingItemsAlongSegment(items, 945, 190, 945, 190)).toEqual(['d1'])
    expect(hitTestDrawingItemsAlongSegment(items, 0, 0, 50, 0)).toEqual([])
  })

  it('collects every drawing on the path, each once', () => {
    const two = buildDrawingRenderItems([TRENDLINE, BRUSH], makeView(), undefined)
    const hits = hitTestDrawingItemsAlongSegment(two, 940, 100, 950, 280)
    expect(hits).toEqual(['d1', 'b1'])
  })

  it('hits a position through its zone, away from every line', () => {
    const position: Drawing = {
      ...TRENDLINE,
      id: 'p1',
      kind: 'position-long',
      targetPrice: 110,
      stopPrice: 90,
    }
    const positionItems = buildDrawingRenderItems([position], makeView(), undefined)
    // The profit zone spans y 180..200 for x 90..1800; y 190 at
    // x 200..300 is inside the zone but 10 px from the entry line.
    expect(hitTestDrawingItemsAlongSegment(positionItems, 200, 190, 300, 190)).toEqual(['p1'])
  })
})

const A3_MS = 1_699_997_840_000 // T0 + 1440 s -> x 360 in the view

describe('v1 tool set (lines, channel, shapes, text)', () => {
  it('rejects a channel without its offset and a text without its text', () => {
    const channel = {
      drawings: [
        {
          id: 'c1',
          paneIndex: 0,
          kind: 'parallel-channel',
          anchors: [
            { timeMs: A1_MS, price: 100 },
            { timeMs: A3_MS, price: 120 },
          ],
          color: '#9a8ac6',
        },
      ],
    }
    expect(parseDrawingSet(channel)).toBeUndefined()
    const text = {
      drawings: [
        {
          id: 't1',
          paneIndex: 0,
          kind: 'text',
          anchors: [
            { timeMs: A1_MS, price: 100 },
            { timeMs: A1_MS, price: 100 },
          ],
          color: '#9a8ac6',
        },
      ],
    }
    expect(parseDrawingSet(text)).toBeUndefined()
  })

  it('derives the channel offset from the third point against the base line', () => {
    const first = { timeMs: A1_MS, price: 100 }
    const second = { timeMs: A3_MS, price: 120 }
    const midMs = (A1_MS + A3_MS) / 2
    expect(channelLinePriceAt(first, second, midMs)).toBe(110)
    expect(channelOffsetForPoint(first, second, { timeMs: midMs, price: 105 })).toBe(-5)
  })

  it('spans a horizontal line across the whole pane at its anchor price', () => {
    const line: Drawing = {
      id: 'h1',
      paneIndex: 0,
      kind: 'horizontal-line',
      anchors: [
        { timeMs: A1_MS, price: 100 },
        { timeMs: A1_MS, price: 100 },
      ],
      color: '#9a8ac6',
    }
    const items = buildDrawingRenderItems([line], makeView(), undefined)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ kind: 'segment', x1: -64, x2: 864, y1: 200, y2: 200 })
  })

  it('builds the channel as base + offset rail over a fill, with an offset handle', () => {
    const channel: Drawing = {
      id: 'c1',
      paneIndex: 0,
      kind: 'parallel-channel',
      anchors: [
        { timeMs: A1_MS, price: 100 },
        { timeMs: A3_MS, price: 120 },
      ],
      color: '#9a8ac6',
      channelOffset: -10,
    }
    const items = buildDrawingRenderItems([channel], makeView(), 'c1')
    const segments = items.filter((item) => item.kind === 'segment')
    // Base rail y 200 -> 160; offset rail at prices 90/110 -> y 220/180.
    expect(segments.map((item) => [item.y1, item.y2])).toEqual([
      [200, 160],
      [220, 180],
    ])
    expect(items.some((item) => item.kind === 'polygon')).toBe(true)
    const offsetHandle = items.find((item) => item.kind === 'handle' && item.part === 'offset')
    expect(offsetHandle).toMatchObject({ x: 225, y: 200 })
    // The rail's midpoint is grabbable as the offset part.
    expect(hitTestDrawingItems(items, 225, 200)).toEqual({ drawingId: 'c1', part: 'offset' })
  })

  it('grabs a rectangle by its interior and a text note by its chip', () => {
    const rectangle: Drawing = {
      id: 'r1',
      paneIndex: 0,
      kind: 'rectangle',
      anchors: [
        { timeMs: A1_MS, price: 100 },
        { timeMs: A3_MS, price: 120 },
      ],
      color: '#9a8ac6',
    }
    const rectItems = buildDrawingRenderItems([rectangle], makeView(), undefined)
    expect(rectItems.filter((item) => item.kind === 'segment')).toHaveLength(4)
    expect(hitTestDrawingItems(rectItems, 200, 180)).toEqual({ drawingId: 'r1', part: 'body' })

    const note: Drawing = {
      id: 't1',
      paneIndex: 0,
      kind: 'text',
      anchors: [
        { timeMs: A1_MS, price: 100 },
        { timeMs: A1_MS, price: 100 },
      ],
      color: '#9a8ac6',
      text: 'Note',
    }
    const textItems = buildDrawingRenderItems([note], makeView(), undefined)
    expect(textItems[0]).toMatchObject({ kind: 'text-label', x: 90, y: 200, text: 'Note' })
    expect(hitTestDrawingItems(textItems, 100, 200)).toEqual({ drawingId: 't1', part: 'body' })
  })

  it('carries stored width and dash style onto segments and hides hidden drawings', () => {
    const styled: Drawing = { ...TRENDLINE, lineWidth: 3, lineStyle: 'dashed' }
    const [segment] = buildDrawingRenderItems([styled], makeView(), undefined)
    expect(segment).toMatchObject({ widthPx: 3, lineStyle: 'dashed' })
    const hidden: Drawing = { ...TRENDLINE, id: 'd2', hidden: true }
    expect(buildDrawingRenderItems([hidden], makeView(), undefined)).toHaveLength(0)
  })
})
