import { type PineRunResult } from "../../shared/pine-run-result.js"
import { type PineTableCellView } from "../../shared/pine-table-cell-view.js"
import { type PineTableView } from "../../shared/pine-table-view.js"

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

/**
 * Lay a table's written cells out over its declared grid. A merge
 * marks every slot it spans as covered so the renderer emits exactly
 * one element per visible slot; positions without a written cell
 * stay in the grid as empty slots, because a table's shape is part of
 * what the script said.
 */
export function buildTableGrid(table: PineTableView): TableGridSlot[][] {
  const byPosition = new Map<string, PineTableCellView>()
  for (const cell of table.cells) {
    byPosition.set(`${cell.column},${cell.row}`, cell)
  }
  const covered = new Set<string>()
  for (const cell of table.cells) {
    const endColumn = cell.mergedEndColumn ?? cell.column
    const endRow = cell.mergedEndRow ?? cell.row
    for (let column = cell.column; column <= endColumn; column += 1) {
      for (let row = cell.row; row <= endRow; row += 1) {
        if (column !== cell.column || row !== cell.row) {
          covered.add(`${column},${row}`)
        }
      }
    }
  }
  const grid: TableGridSlot[][] = []
  for (let row = 0; row < table.rows; row += 1) {
    const slots: TableGridSlot[] = []
    for (let column = 0; column < table.columns; column += 1) {
      const cell = byPosition.get(`${column},${row}`)
      slots.push({
        column,
        row,
        cell,
        colSpan: cell ? (cell.mergedEndColumn ?? cell.column) - column + 1 : 1,
        rowSpan: cell ? (cell.mergedEndRow ?? cell.row) - row + 1 : 1,
        covered: covered.has(`${column},${row}`),
      })
    }
    grid.push(slots)
  }
  return grid
}

/** One script's tables, as the bottom panel's per-script tab shows them. */
export interface TableTabEntry {
  readonly key: string
  readonly name: string
  readonly tables: readonly PineTableView[]
}

/**
 * The tabs the bottom panel owes for tables: one per applied study
 * whose run produced at least one table, in the order the studies
 * were handed in. A study without tables earns no tab, so a layout
 * of table-free scripts leaves the panel exactly as it was.
 */
export function collectTableTabs(
  applied: readonly {
    readonly key: string
    readonly name: string
    readonly result: PineRunResult
  }[],
): TableTabEntry[] {
  const tabs: TableTabEntry[] = []
  for (const entry of applied) {
    if (entry.result.tables.length > 0) {
      tabs.push({ key: entry.key, name: entry.name, tables: entry.result.tables })
    }
  }
  return tabs
}
