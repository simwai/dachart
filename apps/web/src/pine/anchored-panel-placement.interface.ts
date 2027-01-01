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
