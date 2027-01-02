import { type McpPaneView } from './mcp-pane-view.interface.js'

export interface McpLayoutDetailView {
  readonly id: string
  readonly name: string
  readonly panes: readonly McpPaneView[]
  readonly createdAt: string
  readonly updatedAt: string
}
