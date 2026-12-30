import { type PineTableView } from "../../shared/pine-table-view.js"

/** One script's tables, as the bottom panel's per-script tab shows them. */
export interface TableTabEntry {
  readonly key: string
  readonly name: string
  readonly tables: readonly PineTableView[]
}
