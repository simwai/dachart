import { describe, expect, it } from 'vitest'

import { contrastRatio, readableTextOn } from '../apps/web/src/pine/label-contrast.js'

// The trade-marker palette from trade-markers.ts (Simon's Pine
// template colours): every fill must carry its text at AA contrast
// for the 10px tag size, i.e. a ratio of at least 4.5.
const TRADE_FILLS: readonly string[] = ['#68df99', '#ef922e', '#abedc6', '#f2a654']

describe('readableTextOn', () => {
  it('puts dark ink on every trade-marker fill', () => {
    for (const fill of TRADE_FILLS) {
      expect(readableTextOn(fill)).toBe('#17141f')
    }
  })

  it('keeps every trade-marker fill at or above the AA floor', () => {
    for (const fill of TRADE_FILLS) {
      expect(contrastRatio(fill, readableTextOn(fill))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps white on dark fills', () => {
    expect(readableTextOn('#131722')).toBe('#ffffff')
    expect(readableTextOn('#1a1b1f')).toBe('#ffffff')
  })

  it('reads translucent fills as their composite over the chart background', () => {
    // Half-transparent magic mint over the near-black chart reads
    // mid-dark, where white wins; the opaque fill takes the ink.
    expect(readableTextOn('#abedc6')).toBe('#17141f')
    expect(readableTextOn('rgba(171, 237, 198, 0.35)')).toBe('#ffffff')
  })

  it('falls back to white for a colour it cannot parse', () => {
    expect(readableTextOn('not-a-color')).toBe('#ffffff')
    expect(contrastRatio('not-a-color', '#ffffff')).toBe(0)
  })
})
