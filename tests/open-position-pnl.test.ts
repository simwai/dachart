import { describe, expect, it } from 'vitest'

import { openPositionPnl } from '../packages/shared/src/open-position-pnl.js'

describe('openPositionPnl', () => {
  it('marks a long at the last close against its average entry', () => {
    expect(openPositionPnl({ size: 2, avgPrice: 100 }, 110)).toBeCloseTo(20)
    expect(openPositionPnl({ size: 2, avgPrice: 100 }, 90)).toBeCloseTo(-20)
  })

  it('marks a short (negative size) the other way round', () => {
    expect(openPositionPnl({ size: -2, avgPrice: 100 }, 90)).toBeCloseTo(20)
    expect(openPositionPnl({ size: -2, avgPrice: 100 }, 110)).toBeCloseTo(-20)
  })

  it('stays absent without a last close instead of faking a flat zero', () => {
    expect(openPositionPnl({ size: 2, avgPrice: 100 }, undefined)).toBeUndefined()
  })
})
