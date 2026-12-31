import { describe, expect, it } from 'vitest'

import {
  WATERMARK_AXIS_ALLOWANCE_PX,
  WATERMARK_GAP_PX,
  WATERMARK_TIME_AXIS_PX,
  watermarkInsets,
} from '../apps/web/src/pine/watermark-insets-helpers.js'

describe('watermarkInsets', () => {
  it("parks at the bare gap on a right scale: the plot's left edge is the wrapper's", () => {
    expect(watermarkInsets('right')).toEqual({
      leftPx: WATERMARK_GAP_PX,
      bottomPx: WATERMARK_TIME_AXIS_PX + WATERMARK_GAP_PX,
    })
    expect(watermarkInsets('right').leftPx).toBe(8)
  })

  it('clears the widest axis plus the gap when the scale is on the left', () => {
    // The axis strip occupies the wrapper's left edge there, so the
    // mark must start past the widest axis the app renders.
    expect(watermarkInsets('left')).toEqual({ leftPx: 96, bottomPx: 36 })
    expect(watermarkInsets('left').leftPx).toBe(WATERMARK_AXIS_ALLOWANCE_PX + WATERMARK_GAP_PX)
  })

  it('parks the mark the same height above the time axis on either side', () => {
    expect(watermarkInsets('right').bottomPx).toBe(36)
    expect(watermarkInsets('left').bottomPx).toBe(36)
  })

  it('builds the bottom inset from the measured axis strip height', () => {
    // The strip's height follows the rendering device's font
    // metrics, so a strip measured shorter or taller than the
    // fallback must move the bottom inset by the same amount -- the
    // gap above the plot's bottom edge stays the gap.
    expect(watermarkInsets('right', 24).bottomPx).toBe(24 + WATERMARK_GAP_PX)
    expect(watermarkInsets('left', 34).bottomPx).toBe(34 + WATERMARK_GAP_PX)
    expect(watermarkInsets('left', 24).leftPx).toBe(96)
  })

  it('keeps the whole mark clear of the axis strip at the allowance width', () => {
    // On a left scale the mark extends right from its left inset, so
    // an inset at or beyond the axis width is what keeps it off the
    // axis labels.
    expect(watermarkInsets('left').leftPx).toBeGreaterThan(WATERMARK_AXIS_ALLOWANCE_PX)
  })
})
