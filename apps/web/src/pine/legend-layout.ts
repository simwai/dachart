/**
 * Geometry of a pane's top-right corner: the stack-move arrows park
 * at the plot's top-right, and the in-pane legend must end before
 * they begin. Both offsets derive from the price axis width, so they
 * are computed in one place and the clearance between the legend's
 * right edge and the arrows' left edge is a single named number,
 * not two magic constants drifting apart in two components. The
 * offsets do not depend on how many rows the legend stacks: rows
 * pile downward from the top, only the first row shares the arrows'
 * band, and every row is boxed by the same right offset.
 */

export const STACK_MOVE_BUTTON_PX = 22
export const STACK_MOVE_GAP_PX = 4
export const STACK_MOVE_CLUSTER_WIDTH_PX = 2 * STACK_MOVE_BUTTON_PX + STACK_MOVE_GAP_PX

/** The plot's own chrome keeps this much room from the price axis. */
export const AXIS_GAP_PX = 4

/** Breathing room between the legend's right edge and the arrows. */
export const LEGEND_CLUSTER_GAP_PX = 8

/** Right offset of the stack-move cluster from the pane's right edge. */
export function stackMovesRightOffsetPx(axisWidthPx: number): number {
  return axisWidthPx + AXIS_GAP_PX
}

/**
 * Right offset of the legend's box from the pane's right edge. With
 * no arrows the legend may run to the plot edge; with arrows it ends
 * LEGEND_CLUSTER_GAP_PX before the cluster begins, so no legend row
 * -- however long its name or values -- can reach the arrows.
 */
export function legendRightOffsetPx(axisWidthPx: number, arrowsVisible: boolean): number {
  return (
    axisWidthPx +
    AXIS_GAP_PX +
    (arrowsVisible ? STACK_MOVE_CLUSTER_WIDTH_PX + LEGEND_CLUSTER_GAP_PX : 0)
  )
}
