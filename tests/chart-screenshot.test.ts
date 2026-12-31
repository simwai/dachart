import { describe, expect, it } from 'vitest'

import {
  brandMarkLayout,
  screenshotFilename,
  stackScreenshotGeometry,
} from '../apps/web/src/utils/chart/chart-screenshot.js'

describe('stackScreenshotGeometry', () => {
  it('stacks canvases top to bottom in input order', () => {
    const geometry = stackScreenshotGeometry([
      { width: 800, height: 340 },
      { width: 820, height: 150 },
      { width: 820, height: 150 },
    ])
    expect(geometry.width).toBe(820)
    expect(geometry.height).toBe(640)
    expect(geometry.offsets).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 340 },
      { x: 0, y: 490 },
    ])
  })

  it('takes the width from the widest canvas, never the first', () => {
    const geometry = stackScreenshotGeometry([
      { width: 760, height: 300 },
      { width: 800, height: 120 },
    ])
    expect(geometry.width).toBe(800)
    expect(geometry.height).toBe(420)
  })

  it('is empty for no canvases', () => {
    expect(stackScreenshotGeometry([])).toEqual({ width: 0, height: 0, offsets: [] })
  })

  it('keeps a single canvas at the origin at its own size', () => {
    expect(stackScreenshotGeometry([{ width: 640, height: 480 }])).toEqual({
      width: 640,
      height: 480,
      offsets: [{ x: 0, y: 0 }],
    })
  })
})

describe('brandMarkLayout', () => {
  const brand = { pixelRatio: 2 }

  it("anchors the brand at the main canvas's bottom-left, above the time axis", () => {
    const sizes = [
      { width: 800, height: 340 },
      { width: 820, height: 150 },
    ]
    const geometry = stackScreenshotGeometry(sizes)
    const layout = brandMarkLayout(geometry, sizes, { ...brand, mainIndex: 0 })
    expect(layout).toEqual({
      x: 20,
      baselineY: 340 - 60,
      fontPx: 24,
      markWidthPx: 48,
      markHeightPx: 36,
      gapPx: 10,
    })
  })

  it('follows the main canvas when a sub-pane stacks above it', () => {
    const sizes = [
      { width: 820, height: 150 },
      { width: 800, height: 340 },
    ]
    const geometry = stackScreenshotGeometry(sizes)
    const layout = brandMarkLayout(geometry, sizes, { ...brand, mainIndex: 1 })
    expect(layout?.baselineY).toBe(150 + 340 - 60)
    expect(layout?.x).toBe(20)
  })

  it('is undefined when the main canvas is not in the stack', () => {
    const sizes = [{ width: 800, height: 340 }]
    const geometry = stackScreenshotGeometry(sizes)
    expect(brandMarkLayout(geometry, sizes, { ...brand, mainIndex: 3 })).toBeUndefined()
  })
})

describe('screenshotFilename', () => {
  it('names the file symbol, timeframe and a zero-padded local stamp', () => {
    const now = new Date(2026, 11, 28, 7, 5, 30)
    expect(screenshotFilename('BTCUSDT', '4h', now)).toBe('BTCUSDT-4h-20261228-0705.png')
  })

  it('pads single-digit months and days', () => {
    const now = new Date(2027, 0, 3, 19, 45, 0)
    expect(screenshotFilename('ETHUSDT', '1d', now)).toBe('ETHUSDT-1d-20270103-1945.png')
  })
})
