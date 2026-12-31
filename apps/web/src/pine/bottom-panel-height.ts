/**
 * Height bookkeeping for the bottom panel (strategy tester + Pine
 * tables) below the chart.
 *
 * The panel resizes by dragging its top handle. On the phone the
 * drag settles into one of three snap stops -- minimized (just the
 * handle bar), compact and expanded -- because a sheet the user
 * flings should land somewhere deliberate. On wider layouts the
 * drag is continuous and the released height stands, the way the
 * chart pane's stack splits keep the px they were dragged to.
 *
 * The floor of every drag is the header bar itself: a panel dragged
 * all the way down is minimized, not stranded at some taller
 * minimum with its content still eating the chart. An earlier
 * version of the phone sheet floored the drag at 160 px and knew
 * only the compact/expanded stops, which made minimizing by resize
 * impossible; the regression tests pin the floor to the header.
 */

export type PanelSnap = 'minimized' | 'compact' | 'expanded'

/** Snap stops as fractions of the viewport height. */
export const PANEL_COMPACT_VIEWPORT_RATIO = 0.4
export const PANEL_EXPANDED_VIEWPORT_RATIO = 0.75

/**
 * How far above the header bar a released height may sit and still
 * count as minimized: a finger or cursor never lands on the exact
 * pixel, so the minimized state has a small landing zone.
 */
export const PANEL_MINIMIZE_SLOP_PX = 8

/** The panel height each snap stop stands for. */
export function panelSnapHeightPx(
  snap: PanelSnap,
  viewportHeight: number,
  headerHeightPx: number,
): number {
  if (snap === 'minimized') {
    return headerHeightPx
  }
  if (snap === 'expanded') {
    return Math.round(viewportHeight * PANEL_EXPANDED_VIEWPORT_RATIO)
  }
  return Math.round(viewportHeight * PANEL_COMPACT_VIEWPORT_RATIO)
}

/**
 * Clamp a live drag height: never below the header bar (that is the
 * minimized state), never above the expanded stop. On a viewport
 * shorter than the header itself the header wins, so the panel can
 * still be minimized rather than forced open.
 */
export function clampPanelDragHeightPx(
  heightPx: number,
  viewportHeight: number,
  headerHeightPx: number,
): number {
  const max = Math.max(headerHeightPx, Math.round(viewportHeight * PANEL_EXPANDED_VIEWPORT_RATIO))
  return Math.min(max, Math.max(headerHeightPx, heightPx))
}

/**
 * The snap stop a released phone drag settles into: the nearest
 * stop's height, with ties going to the lower stop -- a pull that
 * ends exactly between minimized and compact was aimed down, and
 * stranding the sheet half-open is the one outcome nobody wants.
 */
export function resolvePanelSnap(
  heightPx: number,
  viewportHeight: number,
  headerHeightPx: number,
): PanelSnap {
  const stops: readonly PanelSnap[] = ['minimized', 'compact', 'expanded']
  let best: PanelSnap = 'minimized'
  let bestDistance = Number.POSITIVE_INFINITY
  for (const stop of stops) {
    const distance = Math.abs(panelSnapHeightPx(stop, viewportHeight, headerHeightPx) - heightPx)
    if (distance < bestDistance) {
      best = stop
      bestDistance = distance
    }
  }
  return best
}

/** Whether a released height lands in the minimized landing zone. */
export function isMinimizedPanelHeight(heightPx: number, headerHeightPx: number): boolean {
  return heightPx <= headerHeightPx + PANEL_MINIMIZE_SLOP_PX
}
