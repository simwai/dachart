import { type PineTableView } from '@dachart/shared/pine-table-view.interface.js'

/** One script's tables, as the bottom panel's per-script tab shows them. */
export interface TableTabEntry {
  readonly key: string
  readonly name: string
  readonly tables: readonly PineTableView[]
}
