import { describe, expect, it } from 'vitest'

import { type PinePoint } from '../packages/shared/src/pine-point.type.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineSeriesView } from '../packages/shared/src/pine-series-view.interface.js'
import {
  assignMainPaneScales,
  assignSubPaneScales,
  parseDeclaredScale,
} from '../apps/web/src/pine/series-scale.js'

function line(id: string, values: readonly number[]): PineSeriesView {
  return {
    id,
    title: id,
    type: 'line',
    pane: 'main',
    data: values.map((value): PinePoint => ({ value })),
  }
}

function flat(id: string, value: number, bars = 40): PineSeriesView {
  return line(
    id,
    Array.from({ length: bars }, () => value),
  )
}

function ramp(id: string, from: number, to: number, bars = 40): PineSeriesView {
  return line(
    id,
    Array.from({ length: bars }, (_, index) => from + ((to - from) * index) / (bars - 1)),
  )
}

function candles(low: number, high: number, bars = 200): PineCandle[] {
  return Array.from({ length: bars }, (_, index) => ({
    time: 1_700_000_000_000 + index * 14_400_000,
    open: low,
    high,
    low,
    close: (low + high) / 2,
    volume: 1,
  }))
}

const PRICE_CANDLES = candles(42_464, 50_245)

describe('parseDeclaredScale', () => {
  it('reads scale.right out of a study declaration', () => {
    expect(parseDeclaredScale('study("TSL MTF", overlay=true, scale=scale.right)')).toBe('right')
  })

  it('reads scale.none out of a multiline strategy declaration', () => {
    const source = [
      'strategy("X",',
      '  overlay=true,',
      '  scale=scale.none,',
      '  initial_capital=10000)',
    ].join('\n')
    expect(parseDeclaredScale(source)).toBe('none')
  })

  it('returns undefined when the declaration names no scale', () => {
    expect(parseDeclaredScale('indicator("EMA", overlay=false)')).toBeUndefined()
  })

  it('ignores a scale argument on a plot call', () => {
    const source = 'indicator("EMA")\nplot(close, scale=scale.left)'
    expect(parseDeclaredScale(source)).toBeUndefined()
  })

  it('ignores a scale mention inside a declaration comment', () => {
    const source = 'indicator("EMA", // scale=scale.left\n overlay=true)'
    expect(parseDeclaredScale(source)).toBeUndefined()
  })

  it('ignores scale-looking text inside the title string', () => {
    expect(parseDeclaredScale('indicator("My scale=scale.left study")')).toBeUndefined()
  })
})

describe('assignMainPaneScales', () => {
  it('puts a price-like plot on the price scale with its chip', () => {
    const assignments = assignMainPaneScales([ramp('tsl', 42_500, 46_900)], PRICE_CANDLES, {
      declaredScale: undefined,
      side: 'right',
    })
    expect(assignments.get('tsl')).toEqual({
      priceScaleId: 'right',
      followsPaneSide: true,
      lastValueVisible: true,
      excludeFromAutoscale: false,
    })
  })

  it('keeps a foreign-magnitude plot off the price axis and out of the autoscale', () => {
    const assignments = assignMainPaneScales(
      [ramp('buy-line', 43_500, 48_957), flat('stale-stop', 82_917.83)],
      PRICE_CANDLES,
      { declaredScale: undefined, side: 'right' },
    )
    expect(assignments.get('buy-line')?.lastValueVisible).toBe(true)
    expect(assignments.get('stale-stop')).toEqual({
      priceScaleId: 'right',
      followsPaneSide: true,
      lastValueVisible: false,
      excludeFromAutoscale: true,
    })
  })

  it('follows the pane side the user chose', () => {
    const assignments = assignMainPaneScales([ramp('line', 43_000, 49_000)], PRICE_CANDLES, {
      declaredScale: undefined,
      side: 'left',
    })
    expect(assignments.get('line')?.priceScaleId).toBe('left')
  })

  it('honours a declared scale.right for a price-like plot', () => {
    const assignments = assignMainPaneScales([ramp('tsl', 42_500, 46_900)], PRICE_CANDLES, {
      declaredScale: 'right',
      side: 'right',
    })
    expect(assignments.get('tsl')?.lastValueVisible).toBe(true)
    expect(assignments.get('tsl')?.excludeFromAutoscale).toBe(false)
  })

  it('treats every plot of a scale.none study as foreign', () => {
    const assignments = assignMainPaneScales([ramp('line', 43_000, 49_000)], PRICE_CANDLES, {
      declaredScale: 'none',
      side: 'right',
    })
    expect(assignments.get('line')?.lastValueVisible).toBe(false)
    expect(assignments.get('line')?.excludeFromAutoscale).toBe(true)
  })

  it('keeps mutually compatible price plots in one price cluster', () => {
    const assignments = assignMainPaneScales(
      [
        ramp('tenkan', 44_000, 48_565),
        ramp('kijun', 44_800, 47_332),
        ramp('chikou', 42_800, 49_891),
        flat('arm-stop', 82_917.83),
      ],
      PRICE_CANDLES,
      { declaredScale: undefined, side: 'right' },
    )
    for (const id of ['tenkan', 'kijun', 'chikou']) {
      expect(assignments.get(id)?.excludeFromAutoscale).toBe(false)
    }
    expect(assignments.get('arm-stop')?.excludeFromAutoscale).toBe(true)
  })
})

describe('assignSubPaneScales', () => {
  it('gives a single-cluster study the right scale throughout', () => {
    const assignments = assignSubPaneScales([
      ramp('rsi', 29.8, 68.5),
      flat('h70', 70),
      flat('h30', 30),
    ])
    for (const id of ['rsi', 'h70', 'h30']) {
      expect(assignments.get(id)?.priceScaleId).toBe('right')
      expect(assignments.get(id)?.lastValueVisible).toBe(true)
    }
  })

  it("keeps two magnitude worlds on the pane's one scale, owned by the dominant cluster", () => {
    const assignments = assignSubPaneScales([
      ramp('ema-fast', 48_300, 49_400),
      ramp('ema-slow', 48_900, 49_900),
      ramp('rsi', 29.8, 68.5),
      flat('h70', 70),
      flat('h30', 30),
    ])
    // One axis for both worlds -- no plot leaves the pane's right
    // scale -- but the oscillator cluster (three plots against the
    // EMA pair's two) owns it: its values earn the chips and set
    // the autoscale range, while the price-magnitude plots draw at
    // their true values without stretching the axis to the tens of
    // thousands and leaving the oscillator's scale unreadable.
    for (const id of ['rsi', 'h70', 'h30']) {
      expect(assignments.get(id)).toEqual({
        priceScaleId: 'right',
        followsPaneSide: false,
        lastValueVisible: true,
        excludeFromAutoscale: false,
      })
    }
    for (const id of ['ema-fast', 'ema-slow']) {
      expect(assignments.get(id)).toEqual({
        priceScaleId: 'right',
        followsPaneSide: false,
        lastValueVisible: false,
        excludeFromAutoscale: true,
      })
    }
  })

  it('puts a third magnitude world on the same scale, not an overlay scale', () => {
    const assignments = assignSubPaneScales([
      ramp('ema', 48_300, 49_400),
      ramp('rsi', 29.8, 68.5),
      ramp('macd-pct', -2.5, 2.5),
    ])
    for (const id of ['ema', 'rsi', 'macd-pct']) {
      expect(assignments.get(id)?.priceScaleId).toBe('right')
    }
    // Three single-plot worlds tie at one member each, so the
    // first-appearing cluster owns the scale and the other two
    // keep their true positions without an autoscale say.
    expect(assignments.get('ema')?.lastValueVisible).toBe(true)
    expect(assignments.get('ema')?.excludeFromAutoscale).toBe(false)
    for (const id of ['rsi', 'macd-pct']) {
      expect(assignments.get(id)?.lastValueVisible).toBe(false)
      expect(assignments.get(id)?.excludeFromAutoscale).toBe(true)
    }
  })

  it('lets a price-magnitude panel study own its scale outright', () => {
    const assignments = assignSubPaneScales([
      ramp('ema-fast', 48_300, 49_400),
      ramp('ema-slow', 48_900, 49_900),
    ])
    for (const id of ['ema-fast', 'ema-slow']) {
      expect(assignments.get(id)?.lastValueVisible).toBe(true)
      expect(assignments.get(id)?.excludeFromAutoscale).toBe(false)
    }
  })

  it('gives a plot with no values the owner treatment', () => {
    const assignments = assignSubPaneScales([ramp('rsi', 29.8, 68.5), line('empty', [])])
    expect(assignments.get('empty')).toEqual({
      priceScaleId: 'right',
      followsPaneSide: false,
      lastValueVisible: true,
      excludeFromAutoscale: false,
    })
  })
})
