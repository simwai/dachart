import { describe, expect, it } from 'vitest'

import { type PineDrawingView } from '../packages/shared/src/pine-drawing-view.interface.js'
import {
  buildGraphicsItems,
  labelTopAtAnchor,
  pineTextSizePx,
} from '../apps/web/src/pine/script-graphics.js'

describe('pineTextSizePx', () => {
  it('maps the Pine size names to small tag sizes', () => {
    // A strategy's Buy/Sell tags must stay tag-sized next to the
    // candles; the old rendering took them at the layout font size
    // and scattered them across the pane.
    expect(pineTextSizePx('tiny')).toBe(8)
    expect(pineTextSizePx('small')).toBe(9)
    expect(pineTextSizePx('normal')).toBe(10)
    expect(pineTextSizePx('large')).toBe(12)
    expect(pineTextSizePx('huge')).toBe(14)
  })

  it('falls back to the normal size for an absent or unknown name', () => {
    expect(pineTextSizePx(undefined)).toBe(10)
    expect(pineTextSizePx('enormous')).toBe(10)
  })
})

describe('labelTopAtAnchor', () => {
  it('keeps clustered labels at their own anchors instead of fanning them into a column', () => {
    // The ChartPrime "Break Res" cluster: three labels the script
    // anchored within a few px of each other on the same pixel
    // column. Each one must paint at its own anchor top — the old
    // placeTags pass stepped every overlapping label by whole label
    // heights and produced the tidy detached stack.
    const tops = [100, 102, 104].map((y) => labelTopAtAnchor(y, 0, 16, 400))
    expect(tops).toEqual([92, 94, 96])
  })

  it('culls a label whose anchor price lies outside the visible range', () => {
    // The "Break Sup" ghost: its level sat above the visible prices,
    // the scale extrapolated a negative coordinate, and the old clamp
    // dragged the box to the pane's top edge under the legend.
    expect(labelTopAtAnchor(-30, 0, 16, 400)).toBeNull()
    expect(labelTopAtAnchor(430, 0, 16, 400)).toBeNull()
  })

  it('keeps the near-edge clamp for an anchor just inside the range', () => {
    expect(labelTopAtAnchor(3, 0, 16, 400)).toBe(0)
    expect(labelTopAtAnchor(397, 0, 16, 400)).toBe(384)
  })

  it("applies the label style's offset from the anchor", () => {
    expect(labelTopAtAnchor(100, 12, 16, 400)).toBe(104)
    expect(labelTopAtAnchor(100, -12, 16, 400)).toBe(80)
  })
})

describe('buildGraphicsItems box extension', () => {
  const candles = [
    { time: 1_700_000_000_000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
    { time: 1_700_003_600_000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
  ]

  function boxDrawing(extend: string | undefined): PineDrawingView {
    return {
      id: 'box-1',
      kind: 'box',
      bar: 1,
      props: {
        left: 1,
        top: 110,
        right: 2,
        bottom: 105,
        xloc: 'bar_index',
        bgcolor: '#ff000080',
        border_color: '#ff0000',
        ...(extend !== undefined ? { extend } : {}),
      },
    }
  }

  it('carries extend.both into both edge flags and keeps the box whose right edge sits past the last bar', () => {
    const build = buildGraphicsItems([boxDrawing('both')], [], [], candles)
    expect(build.items).toEqual([
      expect.objectContaining({ kind: 'box', extendLeft: true, extendRight: true }),
    ])
  })

  it('leaves an unextended box unextended', () => {
    const drawing = boxDrawing(undefined)
    const build = buildGraphicsItems(
      [{ ...drawing, props: { ...drawing.props, right: 1 } }],
      [],
      [],
      candles,
    )
    expect(build.items).toEqual([
      expect.objectContaining({ kind: 'box', extendLeft: false, extendRight: false }),
    ])
  })

  it('drops an unextended box whose edge sits past the last bar', () => {
    const build = buildGraphicsItems([boxDrawing(undefined)], [], [], candles)
    expect(build.items).toEqual([])
  })
})

describe('buildGraphicsItems label sizes', () => {
  it("carries the script's declared size into the label item", () => {
    const drawing: PineDrawingView = {
      id: 'label-1',
      kind: 'label',
      bar: 0,
      props: { x: 0, y: 100, xloc: 'bar_index', text: 'Tag', size: 'small' },
    }
    const candles = [
      { time: 1_700_000_000_000, open: 100, high: 101, low: 99, close: 100, volume: 1 },
    ]
    const build = buildGraphicsItems([drawing], [], [], candles)
    expect(build.items).toEqual([
      expect.objectContaining({ kind: 'label', text: 'Tag', sizePx: 9 }),
    ])
  })
})
