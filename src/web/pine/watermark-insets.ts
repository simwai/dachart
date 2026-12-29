/**
 * Where the DaChart watermark sits inside a chart pane.
 *
 * The insets are fixed numbers, chosen once, because the mark used
 * to be re-anchored from the chart's live geometry on every tick:
 * its right inset was the price axis width plus a gap, and its
 * bottom inset was the container height minus the pane height. Both
 * inputs move under the mark -- the axis width follows the widest
 * axis label (it steps by a character whenever a label gains or
 * loses a digit or a decimal, and the width readable right after a
 * data update is still the previous layout's), and the height
 * difference is only the time-axis strip once the container and the
 * chart's internal layout agree, which mid-resize they do not. The
 * mark visibly swam a few px at a time, all the time.
 *
 * Fixed insets cannot follow the plot edge exactly, so the right
 * inset budgets for the widest axis the app renders instead of the
 * current one: the mark then sits a few px deeper in the plot on
 * narrow-axis symbols and never slides under the axis labels on
 * wide-axis ones. The right inset's inputs are pane-level state --
 * which side the price scale is on, and whether the live dot holds
 * the corner -- so it can move when the user changes the pane's
 * settings, never because data moved. The bottom inset is the one
 * deliberate exception: it is built from the time-axis strip's
 * measured height, because that height is a property of the device
 * rendering the chart, not of the data or the layout -- a constant
 * measured on one machine parks the mark visibly off the plot's
 * bottom edge on another.
 */

/** The gap between the mark and the plot edge it parks against. */
export const WATERMARK_GAP_PX = 8

/**
 * The widest price axis the app renders, in px: at the chart's
 * monospace 12 px axis font a label character costs ~7.2 px over a
 * ~22 px strip overhead, and the longest labels (six integer digits
 * plus two decimals, e.g. BTC above 100,000, or a zoomed-in fractional
 * tick step) run nine characters. Measured on the live chart: 80 px
 * for five-digit prices, 88 px past the 100,000 boundary.
 */
export const WATERMARK_AXIS_ALLOWANCE_PX = 88

/**
 * The strip the live dot occupies in the plot's bottom-right corner:
 * when the dot is present the mark stops this far short of the edge
 * so the two never touch.
 */
export const WATERMARK_LIVE_DOT_RESERVE_PX = 20

/**
 * The time-axis strip under the plot is 28 px tall at the chart's
 * fixed axis font on the machines this was measured on. It is only
 * the fallback: the component measures the painted strip and passes
 * the real height in, because the strip's height follows the axis
 * font metrics of the device that renders it, and a bottom inset
 * computed from a height the device does not have parks the mark
 * that many px away from the plot's bottom edge.
 */
export const WATERMARK_TIME_AXIS_PX = 28

export interface WatermarkInsets {
  readonly rightPx: number
  readonly bottomPx: number
}

/**
 * The mark's insets from the pane wrapper's bottom-right corner. The
 * wrapper's geometry comes from the layout alone, so these insets
 * hold the mark still through ticks, axis relabels and symbol or
 * timeframe switches; a genuine pane resize moves it once, with the
 * pane. With the price scale on the left, the plot's right edge is
 * the wrapper's right edge and no axis allowance applies.
 *
 * The bottom inset is the gap above the time-axis strip, so it is
 * built from the strip's measured height (the caller passes it;
 * WATERMARK_TIME_AXIS_PX when nothing has been measured yet): the
 * mark then sits the same distance above the plot's bottom edge
 * whatever height the strip really paints at.
 */
export function watermarkInsets(
  scaleSide: "right" | "left",
  hasLiveDot: boolean,
  timeAxisPx: number = WATERMARK_TIME_AXIS_PX,
): WatermarkInsets {
  const dotReserve = hasLiveDot ? WATERMARK_LIVE_DOT_RESERVE_PX : 0
  const rightPx =
    scaleSide === "right"
      ? WATERMARK_AXIS_ALLOWANCE_PX + WATERMARK_GAP_PX + dotReserve
      : WATERMARK_GAP_PX + dotReserve
  return { rightPx, bottomPx: timeAxisPx + WATERMARK_GAP_PX }
}
