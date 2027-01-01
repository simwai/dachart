import { type candleSourceSchema } from './candle-schemas.js'
import { type chartTypeSchema } from './layout.js'
import { type McpStudyView } from './mcp-study-view.interface.js'
import { type z } from 'zod'

export interface McpPaneView {
  readonly index: number
  readonly symbolId: string
  readonly source: z.infer<typeof candleSourceSchema>
  readonly timeframe: string
  readonly chartType: z.infer<typeof chartTypeSchema>
  /** Every study instance applied to the pane, in stored order. */
  readonly studies: readonly McpStudyView[]
}
