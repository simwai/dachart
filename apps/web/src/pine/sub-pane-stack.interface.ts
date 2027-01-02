export interface SubPaneStack {
  /** Entry ids admitted to the stack, in display order: every
   * entry the layout carries (admission no longer refuses). */
  readonly admitted: readonly string[]
  /** Kept for the pane notice's shape: the stack itself refuses
   * nothing now, so this is always false; the add-time cap
   * refusal is reported through the pine store's capRefusedPane
   * instead. */
  readonly capHit: boolean
}
