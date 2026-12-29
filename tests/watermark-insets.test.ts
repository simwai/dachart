import { describe, expect, it } from "vitest"

import {
  WATERMARK_AXIS_ALLOWANCE_PX,
  WATERMARK_GAP_PX,
  WATERMARK_LIVE_DOT_RESERVE_PX,
  WATERMARK_TIME_AXIS_PX,
  watermarkInsets,
} from "../src/web/pine/watermark-insets.js"

describe("watermarkInsets", () => {
  it("clears the widest axis, the gap and the live dot on a right scale", () => {
    expect(watermarkInsets("right", true)).toEqual({
      rightPx: WATERMARK_AXIS_ALLOWANCE_PX + WATERMARK_GAP_PX + WATERMARK_LIVE_DOT_RESERVE_PX,
      bottomPx: WATERMARK_TIME_AXIS_PX + WATERMARK_GAP_PX,
    })
    expect(watermarkInsets("right", true).rightPx).toBe(116)
  })

  it("drops the dot reserve when no live dot holds the corner", () => {
    expect(watermarkInsets("right", false).rightPx).toBe(96)
  })

  it("needs no axis allowance when the scale is on the left", () => {
    // The plot's right edge is the wrapper's right edge there, so the
    // mark parks the gap (plus the dot reserve) from the corner.
    expect(watermarkInsets("left", true)).toEqual({ rightPx: 28, bottomPx: 36 })
    expect(watermarkInsets("left", false)).toEqual({ rightPx: 8, bottomPx: 36 })
  })

  it("parks the mark the same height above the time axis on either side", () => {
    expect(watermarkInsets("right", true).bottomPx).toBe(36)
    expect(watermarkInsets("left", true).bottomPx).toBe(36)
  })

  it("builds the bottom inset from the measured axis strip height", () => {
    // The strip's height follows the rendering device's font
    // metrics, so a strip measured shorter or taller than the
    // fallback must move the bottom inset by the same amount --
    // the gap above the plot's bottom edge stays the gap.
    expect(watermarkInsets("right", true, 24).bottomPx).toBe(24 + WATERMARK_GAP_PX)
    expect(watermarkInsets("left", false, 34).bottomPx).toBe(34 + WATERMARK_GAP_PX)
    expect(watermarkInsets("right", true, 24).rightPx).toBe(116)
  })

  it("keeps the whole mark clear of the axis strip at the allowance width", () => {
    // The mark extends left from its right inset, so an inset at or
    // beyond the axis width is what keeps it off the axis labels.
    expect(watermarkInsets("right", false).rightPx).toBeGreaterThan(WATERMARK_AXIS_ALLOWANCE_PX)
    expect(watermarkInsets("right", true).rightPx).toBeGreaterThan(WATERMARK_AXIS_ALLOWANCE_PX)
  })
})
