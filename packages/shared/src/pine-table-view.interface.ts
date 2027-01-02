import { type PineTableCellView } from './pine-table-cell-view.interface.js'

/**
 * A script table's final state: the grid as of the run's last bar,
 * which is what any chart surface can show -- historical table states
 * are not part of the result.
 */
export interface PineTableView {
  readonly id: string
  /**
   * The engine's position name ("top_right", ...). The bottom panel's
   * tables tab is the table's location in this app, so the position a
   * script asked for is carried as information, not honoured as layout.
   */
  readonly position: string
  readonly columns: number
  readonly rows: number
  readonly backgroundColor?: string
  readonly borderColor?: string
  readonly borderWidth?: number
  readonly frameColor?: string
  readonly frameWidth?: number
  /**
   * The table's own text defaults from `table.new`, carried because a
   * cell written only through `table.cell_set_*` calls holds no colour
   * or size of its own -- the renderer resolves those cells through
   * these, the way TradingView cascades them.
   */
  readonly textColor?: string
  /** Engine size name: "tiny" | "small" | "normal" | "large" | "huge". */
  readonly textSize?: string
  /** Written cells only; a grid position without an entry is empty. */
  readonly cells: readonly PineTableCellView[]
}
