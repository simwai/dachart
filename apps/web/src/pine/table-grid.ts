import { type PineRunResult } from '@dachart/shared/pine-run-result.interface.js'

import { type PineTableCellView } from '@dachart/shared/pine-table-cell-view.interface.js'

import { type PineTableView } from '@dachart/shared/pine-table-view.interface.js'

import { type TableGridSlot } from './table-grid-slot.interface.js'

import { type TableTabEntry } from './table-tab-entry.interface.js'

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

/**
 * The tabs the bottom panel owes for tables: one per applied study
 * whose run produced at least one table, in the order the studies
 * were handed in. A study without tables earns no tab, so a layout
 * of table-free scripts leaves the panel exactly as it was.
 */
export function collectTableTabs(
  applied: ReadonlyArray<{
    readonly key: string
    readonly name: string
    readonly result: PineRunResult
  }>,
): TableTabEntry[] {
  const tabs: TableTabEntry[] = []
  for (const entry of applied) {
    if (entry.result.tables.length > 0) {
      tabs.push({ key: entry.key, name: entry.name, tables: entry.result.tables })
    }
  }
  return tabs
}
