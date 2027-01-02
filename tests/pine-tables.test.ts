import { describe, expect, it } from 'vitest'

import {
  PINE_PROTOCOL_VERSION,
  pineTableCellViewSchema,
  pineTableViewSchema,
} from '../packages/shared/src/pine.js'
import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineRunResult } from '../packages/shared/src/pine-run-result.interface.js'
import { type PineTableView } from '../packages/shared/src/pine-table-view.interface.js'
import { runPineScript } from '../packages/shared/src/pine-runner.js'
import { buildTableGrid, collectTableTabs } from '../apps/web/src/pine/table-grid.js'

function candles(count: number): PineCandle[] {
  return Array.from({ length: count }, (_, index) => ({
    time: 1_700_000_000_000 + index * 3_600_000,
    open: 100 + index,
    high: 101 + index,
    low: 99 + index,
    close: 100.5 + index,
    volume: 10,
  }))
}

function run(source: string): PineRunResult {
  return runPineScript({
    protocolVersion: PINE_PROTOCOL_VERSION,
    source,
    symbol: 'BTCUSDT',
    timeframe: '60',
    candles: candles(60),
    inputs: {},
  })
}

const TABLE_SCRIPT = `//@version=5
indicator("Table Probe", overlay=true)
var t = table.new(position.top_right, 2, 3, bgcolor=color.new(color.black, 20), border_width=1)
if barstate.islast
    table.cell(t, 0, 0, "Symbol", text_color=color.yellow, bgcolor=color.new(color.blue, 50))
    table.cell(t, 1, 0, syminfo.ticker)
    table.cell(t, 0, 1, "Close")
    table.cell_set_text(t, 1, 1, str.tostring(close))
    table.cell_set_bgcolor(t, 1, 1, color.green)
    table.cell(t, 0, 2, "Merged cell", text_size=size.large)
    table.merge_cells(t, 0, 2, 1, 2)
plot(close)
`

describe('pine table projection', () => {
  it("projects a table script's final grid with texts and colours", () => {
    const result = run(TABLE_SCRIPT)
    expect(result.errors).toEqual([])
    expect(result.tables).toHaveLength(1)
    const table = result.tables[0]
    expect(table).toMatchObject({
      position: 'top_right',
      columns: 2,
      rows: 3,
      backgroundColor: '#363A45cc',
      borderWidth: 1,
    })
    expect(table?.cells).toEqual([
      {
        column: 0,
        row: 0,
        text: 'Symbol',
        textColor: '#FFEB3B',
        backgroundColor: '#2962FF80',
        textSize: 'normal',
        textHAlign: 'center',
        textVAlign: 'center',
      },
      {
        column: 1,
        row: 0,
        text: 'BTCUSDT',
        textColor: '#FFFFFF',
        textSize: 'normal',
        textHAlign: 'center',
        textVAlign: 'center',
      },
      {
        column: 0,
        row: 1,
        text: 'Close',
        textColor: '#FFFFFF',
        textSize: 'normal',
        textHAlign: 'center',
        textVAlign: 'center',
      },
      { column: 1, row: 1, text: '159.5', backgroundColor: '#4CAF50' },
      {
        column: 0,
        row: 2,
        text: 'Merged cell',
        textColor: '#FFFFFF',
        textSize: 'large',
        textHAlign: 'center',
        textVAlign: 'center',
        mergedEndColumn: 1,
        mergedEndRow: 2,
      },
    ])
  })

  it('projects no tables for a script that never creates one', () => {
    const result = run(`//@version=5
indicator("Plain", overlay=true)
plot(close)
`)
    expect(result.errors).toEqual([])
    expect(result.tables).toEqual([])
  })

  it('keeps only the tables a script did not delete, with cleared cells gone', () => {
    const result = run(`//@version=5
indicator("Lifecycle", overlay=true)
var keep = table.new(position.top_left, 1, 2)
var gone = table.new(position.top_right, 1, 1)
table.cell(keep, 0, 0, "stale")
table.cell(gone, 0, 0, "gone")
if barstate.islast
    table.clear(keep)
    table.cell(keep, 0, 1, "fresh")
    table.delete(gone)
plot(close)
`)
    expect(result.errors).toEqual([])
    expect(result.tables).toHaveLength(1)
    expect(result.tables[0]?.cells).toEqual([
      {
        column: 0,
        row: 1,
        text: 'fresh',
        textColor: '#FFFFFF',
        textSize: 'normal',
        textHAlign: 'center',
        textVAlign: 'center',
      },
    ])
  })

  it('applies table.new text defaults to cells that do not set their own', () => {
    const result = run(`//@version=5
indicator("Table Text Defaults", overlay=true)
var t = table.new(position.top_right, 1, 2, text_color=color.white, text_size=size.small)
if barstate.islast
    table.cell(t, 0, 0, "x")
    table.cell_set_text(t, 0, 1, "y")
plot(close)
`)
    expect(result.errors).toEqual([])
    expect(result.warnings).not.toContain('Ignored unsupported argument: table.new(text_color)')
    expect(result.warnings).not.toContain('Ignored unsupported argument: table.new(text_size)')
    expect(result.tables).toHaveLength(1)
    const table = result.tables[0]
    expect(table).toMatchObject({ textColor: '#FFFFFF', textSize: 'small' })
    expect(table?.cells).toEqual([
      {
        column: 0,
        row: 0,
        text: 'x',
        textColor: '#FFFFFF',
        textSize: 'small',
        textHAlign: 'center',
        textVAlign: 'center',
      },
      // Written only through a cell_set call, this cell holds no
      // colour or size of its own; the table's defaults above are
      // what the renderer resolves it through.
      { column: 0, row: 1, text: 'y' },
    ])
  })

  it('keeps table cells out of the drawing wire props', () => {
    const result = run(TABLE_SCRIPT)
    const drawing = result.drawings.find((entry) => entry.kind === 'table')
    expect(drawing).toBeDefined()
    expect(drawing?.props).not.toHaveProperty('cells')
    expect(drawing?.props['columns']).toBe(2)
  })
})

describe('pine table wire schemas', () => {
  const view: PineTableView = {
    id: 'table_0',
    position: 'top_right',
    columns: 2,
    rows: 1,
    backgroundColor: '#000000',
    cells: [{ column: 0, row: 0, text: 'x', mergedEndColumn: 1, mergedEndRow: 0 }],
  }

  it('accepts a projected table view', () => {
    expect(pineTableViewSchema.parse(view)).toEqual(view)
  })

  it('rejects a view whose grid size is not a number', () => {
    const parsed = pineTableViewSchema.safeParse({ ...view, columns: '2' })
    expect(parsed.success).toBe(false)
  })

  it('rejects a cell at a negative position', () => {
    const parsed = pineTableCellViewSchema.safeParse({ column: -1, row: 0, text: 'x' })
    expect(parsed.success).toBe(false)
  })
})

describe('table grid layout', () => {
  it('marks merge-covered slots and leaves unwritten positions empty', () => {
    const table: PineTableView = {
      id: 'table_0',
      position: 'top_left',
      columns: 3,
      rows: 2,
      cells: [
        { column: 0, row: 0, text: 'wide', mergedEndColumn: 1, mergedEndRow: 0 },
        { column: 2, row: 1, text: 'last' },
      ],
    }
    const grid = buildTableGrid(table)
    expect(grid).toHaveLength(2)
    expect(grid[0]).toHaveLength(3)
    expect(grid[0]?.[0]).toMatchObject({ colSpan: 2, rowSpan: 1, covered: false })
    expect(grid[0]?.[1]).toMatchObject({ covered: true })
    expect(grid[0]?.[2]?.cell).toBeUndefined()
    expect(grid[1]?.[2]?.cell?.text).toBe('last')
  })
})

describe('table tab collection', () => {
  function resultWith(tables: readonly PineTableView[]): PineRunResult {
    const base = run(`//@version=5
indicator("Plain", overlay=true)
plot(close)
`)
    return { ...base, tables }
  }

  it('tabs only the scripts whose runs produced tables', () => {
    const table: PineTableView = {
      id: 'table_0',
      position: 'top_left',
      columns: 1,
      rows: 1,
      cells: [{ column: 0, row: 0, text: 'x' }],
    }
    const tabs = collectTableTabs([
      { key: '0:a', name: 'Dashboard', result: resultWith([table]) },
      { key: '0:b', name: 'Plain', result: resultWith([]) },
    ])
    expect(tabs).toEqual([{ key: '0:a', name: 'Dashboard', tables: [table] }])
  })
})
