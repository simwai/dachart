import { type PineTableCellView } from '@dachart/shared/pine-table-cell-view.interface.js'

/** One slot of a rendered table grid. */
export interface TableGridSlot {
  readonly column: number
  readonly row: number
  /** The written cell, or undefined for a position no cell covers. */
  readonly cell: PineTableCellView | undefined
  readonly colSpan: number
  readonly rowSpan: number
  /** True when a merge starting elsewhere covers this slot. */
  readonly covered: boolean
}
