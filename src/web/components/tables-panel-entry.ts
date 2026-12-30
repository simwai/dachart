import { type PineTableView } from "../../shared/pine-table-view.js"

export interface TablesPanelEntry {
  readonly kind: "tables"
  readonly key: string
  readonly name: string
  readonly tables: readonly PineTableView[]
}
