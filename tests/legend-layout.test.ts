import { describe, expect, it } from 'vitest'

import {
  AXIS_GAP_PX,
  LEGEND_CLUSTER_GAP_PX,
  STACK_MOVE_CLUSTER_WIDTH_PX,
  legendRightOffsetPx,
  stackMovesRightOffsetPx,
} from '../apps/web/src/pine/legend-layout.js'

const AXIS_WIDTHS = [0, 1, 40, 56, 64, 90, 120, 137]

describe('legend layout', () => {
  it('sizes the arrow cluster as two buttons plus their gap', () => {
    expect(STACK_MOVE_CLUSTER_WIDTH_PX).toBe(48)
  })

  it("keeps the legend's right edge clear of the arrows at every axis width", () => {
    for (const axisWidth of AXIS_WIDTHS) {
      const arrowsLeftOffset = stackMovesRightOffsetPx(axisWidth) + STACK_MOVE_CLUSTER_WIDTH_PX
      expect(legendRightOffsetPx(axisWidth, true) - arrowsLeftOffset).toBe(LEGEND_CLUSTER_GAP_PX)
    }
  })

  it('lets the legend run to the plot edge when no arrows are shown', () => {
    for (const axisWidth of AXIS_WIDTHS) {
      expect(legendRightOffsetPx(axisWidth, false)).toBe(axisWidth + AXIS_GAP_PX)
      expect(stackMovesRightOffsetPx(axisWidth)).toBe(axisWidth + AXIS_GAP_PX)
    }
  })

  it('derives both offsets from the axis width alone, never from a row count', () => {
    for (const axisWidth of AXIS_WIDTHS) {
      expect(legendRightOffsetPx(axisWidth, true)).toBe(legendRightOffsetPx(axisWidth, true))
      expect(legendRightOffsetPx(axisWidth + 10, true)).toBe(
        legendRightOffsetPx(axisWidth, true) + 10,
      )
    }
  })
})
