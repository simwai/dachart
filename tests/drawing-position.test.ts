import { describe, expect, it } from 'vitest'

import {
  buildDrawingRenderItems,
  hitTestDrawingItems,
  parseDrawingSet,
  positionLabelText,
  type Drawing,
} from '../packages/shared/src/drawing.js'
import { type DrawingView } from '../packages/shared/src/drawing-view.interface.js'

const T0 = 1_699_996_400
const A1_MS = 1_699_996_760_000
const A2_MS = 1_700_003_600_000

function makeView(): DrawingView {
  return {
    timeToX: (sec) => (sec - T0) / 4,
    priceToY: (price) => (200 - price) * 2,
    width: 800,
    height: 400,
    showFibLabels: false,
  }
}

// Entry 100 at x=90, box right edge x=1800 -> culled edge is x2=1800,
// entry y=200, target 110 -> y=180, stop 95 -> y=210.
const LONG: Drawing = {
  id: 'p1',
  paneIndex: 0,
  kind: 'position-long',
  anchors: [
    { timeMs: A1_MS, price: 100 },
    { timeMs: A2_MS, price: 100 },
  ],
  color: '#9a8ac6',
  targetPrice: 110,
  stopPrice: 95,
}

describe('position drawings', () => {
  it('parses through the stored-set schema with target and stop', () => {
    const parsed = parseDrawingSet(JSON.parse(JSON.stringify({ drawings: [LONG] })) as unknown)
    expect(parsed?.drawings[0]?.targetPrice).toBe(110)
    expect(parsed?.drawings[0]?.stopPrice).toBe(95)
  })

  it('renders a profit zone, a loss zone, three lines and a readout', () => {
    const items = buildDrawingRenderItems([LONG], makeView(), undefined)
    const zones = items.filter((item) => item.kind === 'zone')
    expect(zones.map((zone) => (zone.kind === 'zone' ? zone.tone : ''))).toEqual(['profit', 'loss'])
    const segments = items.filter((item) => item.kind === 'segment')
    expect(segments.map((segment) => (segment.kind === 'segment' ? segment.part : ''))).toEqual([
      'anchor-0',
      'target',
      'stop',
    ])
    const label = items.find((item) => item.kind === 'position-label')
    expect(label?.kind === 'position-label' ? label.text : '').toContain('RR 2.00')
  })

  it('shows entry, width, target and stop handles only when selected', () => {
    const unselected = buildDrawingRenderItems([LONG], makeView(), undefined)
    expect(unselected.some((item) => item.kind === 'handle')).toBe(false)
    const selected = buildDrawingRenderItems([LONG], makeView(), 'p1')
    const parts = selected
      .filter((item) => item.kind === 'handle')
      .map((item) => (item.kind === 'handle' ? item.part : ''))
    expect(parts).toEqual(['anchor-0', 'anchor-1', 'target', 'stop'])
  })

  it('hit-tests the target line as target and the zone interior as body', () => {
    const items = buildDrawingRenderItems([LONG], makeView(), 'p1')
    expect(hitTestDrawingItems(items, 500, 180)?.part).toBe('target')
    expect(hitTestDrawingItems(items, 500, 190)?.part).toBe('body')
    // A taller loss zone (stop 90 -> y 220) has an interior point that
    // is clear of both bounding lines.
    const tall: Drawing = { ...LONG, stopPrice: 90 }
    const tallItems = buildDrawingRenderItems([tall], makeView(), 'p1')
    expect(hitTestDrawingItems(tallItems, 500, 210)?.part).toBe('body')
  })

  it('widens the hit slop for coarse pointers without moving the visuals', () => {
    const trendline: Drawing = {
      id: 't1',
      paneIndex: 0,
      kind: 'trendline',
      anchors: [
        { timeMs: A1_MS, price: 100 },
        { timeMs: A2_MS, price: 110 },
      ],
      color: '#9a8ac6',
    }
    const items = buildDrawingRenderItems([trendline], makeView(), 't1')
    // 15px above the start handle: outside every mouse tolerance,
    // inside the tripled touch tolerance for the handle.
    expect(hitTestDrawingItems(items, 90, 185, 1)).toBeUndefined()
    expect(hitTestDrawingItems(items, 90, 185, 3)?.part).toBe('anchor-0')
  })

  it('computes the readout from the live prices', () => {
    expect(positionLabelText(LONG)).toBe('RR 2.00 · Target +10.00 (+10.00%) · Stop −5.00 (−5.00%)')
    const moved: Drawing = { ...LONG, targetPrice: 105 }
    expect(positionLabelText(moved)).toContain('RR 1.00')
    const bare: Drawing = { ...LONG, targetPrice: undefined, stopPrice: undefined }
    expect(positionLabelText(bare)).toBeUndefined()
  })
})
