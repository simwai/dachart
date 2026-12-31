import { type candleSourceSchema } from "./candle-schemas.js"
import { type RunKind, type ResultMetrics } from "./results.js"
import { type z } from "zod"

export interface ResultSummaryView {
  readonly id: string
  readonly title: string
  readonly strategyName: string
  readonly symbolId: string
  readonly source: z.infer<typeof candleSourceSchema>
  readonly timeframe: string
  readonly fidelityLabel: string
  readonly fillModel: string
  /** Null when the package predates the field; never backfilled. */
  readonly universe: string | null
  readonly runKind: RunKind
  readonly metrics: ResultMetrics
  readonly tradeCount: number
  readonly createdAt: string
}
