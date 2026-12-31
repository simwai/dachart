export interface SubPaneStack {
  /** Entry ids admitted to the stack, in display order. */
  readonly admitted: readonly string[]
  /** True when at least one entry was refused by the cap. */
  readonly capHit: boolean
}
