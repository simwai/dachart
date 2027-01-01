import { type PineTableView } from '@dachart/shared/pine-table-view.interface.js'

export interface TablesPanelEntry {
  readonly kind: 'tables'
  readonly key: string
  readonly name: string
  readonly tables: readonly PineTableView[]
}
