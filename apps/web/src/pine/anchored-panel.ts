/**
 * Placement for a panel that hangs off one end of its trigger (a
 * theme list above a status-bar button, a menu below a toolbar
 * button): an end-anchored panel overflows the viewport's far edge
 * whenever the trigger sits closer to that edge than the panel is
 * wide. That is the normal case on a phone, where the trigger row
 * wraps and the button lands at the row's start, so the clamp is
 * computed from the trigger's measured edge rather than assumed
 * from the layout the panel was designed on.
 */

export interface AnchoredPanelPlacement {
  /** The trigger's anchored edge in viewport pixels (the right edge
   * for a right-anchored panel). */
  readonly anchorEdgePx: number
  /** The panel's width in pixels. */
  readonly panelWidthPx: number
  /** The viewport's width in pixels. */
  readonly viewportWidthPx: number
  /** The room the panel keeps from either viewport edge. */
  readonly marginPx: number
}

/**
 * The horizontal distance (px) an end-anchored panel must move from
 * its anchored position to sit inside the viewport: positive moves
 * it right, negative left, zero when it already fits. A panel wider
 * than the viewport keeps the near margin and overflows the far
 * edge -- the least-bad placement a fixed-width panel has there.
 */
export function anchoredPanelShiftPx(placement: AnchoredPanelPlacement): number {
  const anchoredLeft = placement.anchorEdgePx - placement.panelWidthPx
  const minLeft = placement.marginPx
  const maxLeft = Math.max(
    minLeft,
    placement.viewportWidthPx - placement.marginPx - placement.panelWidthPx,
  )
  const clampedLeft = Math.min(Math.max(anchoredLeft, minLeft), maxLeft)
  return clampedLeft - anchoredLeft
}
