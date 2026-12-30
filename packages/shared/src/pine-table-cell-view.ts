export interface PineTableCellView {
  readonly column: number
  readonly row: number
  readonly text: string
  readonly textColor?: string
  readonly backgroundColor?: string
  /** Engine size name: "tiny" | "small" | "normal" | "large" | "huge". */
  readonly textSize?: string
  /** Engine alignment name: "left" | "center" | "right". */
  readonly textHAlign?: string
  /** Engine alignment name: "top" | "center" | "bottom". */
  readonly textVAlign?: string
  readonly tooltip?: string
  /** Merge extent: this cell spans through (mergedEndColumn, mergedEndRow). */
  readonly mergedEndColumn?: number
  readonly mergedEndRow?: number
}
