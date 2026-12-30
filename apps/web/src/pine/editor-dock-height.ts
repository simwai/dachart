/**
 * Height bookkeeping for the Pine editor docked under the chart on
 * desktop.
 *
 * The dock's code area had a fixed height (280 px) with no way to
 * change it: the divider between the chart and the dock was just the
 * flex boundary between the two, so a script taller than the strip
 * meant scrolling inside a letterbox. The dock now drags by the
 * handle on its top edge, between a floor that keeps the code area
 * usable and a cap that leaves the chart a minimum height of its
 * own -- the editor grows into the chart area, never over it.
 *
 * The dragged height is the code area's height; the dock's chrome
 * (toolbar, console strip, status line) keeps its own size around
 * it, the way the console's strip height is the console body's.
 */

/** The smallest code area that still reads as an editor. */
export const EDITOR_DOCK_MIN_HEIGHT_PX = 160

/** The height the dock starts at, and the double-click reset. */
export const EDITOR_DOCK_DEFAULT_HEIGHT_PX = 280

/**
 * The stored value's absolute ceiling: a height persisted on a tall
 * monitor must still parse on a short one. The live drag clamps far
 * below this through the chart-aware cap; this only bounds what the
 * settings store accepts back.
 */
export const EDITOR_DOCK_MAX_HEIGHT_PX = 1600

/** The chart area never gives up its last slice to the dock. */
export const EDITOR_DOCK_MIN_CHART_HEIGHT_PX = 160

/** One arrow-key press on the handle moves the divider by one line. */
export const EDITOR_DOCK_KEY_STEP_PX = 16

/**
 * The largest code height a drag starting at `startHeightPx` may
 * reach while the chart area measures `chartHeightPx`: every pixel
 * the editor gains comes out of the chart, down to the chart's
 * minimum. A chart already at or below its minimum leaves the drag
 * nowhere to grow.
 */
export function editorDockDragMaxPx(startHeightPx: number, chartHeightPx: number): number {
  return startHeightPx + Math.max(0, chartHeightPx - EDITOR_DOCK_MIN_CHART_HEIGHT_PX)
}

/** Clamp a candidate code height to the floor and the given cap. */
export function clampEditorDockHeightPx(
  heightPx: number,
  maxHeightPx: number = EDITOR_DOCK_MAX_HEIGHT_PX,
): number {
  const max = Math.min(EDITOR_DOCK_MAX_HEIGHT_PX, Math.max(EDITOR_DOCK_MIN_HEIGHT_PX, maxHeightPx))
  return Math.min(max, Math.max(EDITOR_DOCK_MIN_HEIGHT_PX, Math.round(heightPx)))
}
