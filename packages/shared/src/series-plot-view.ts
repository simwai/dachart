import { type candleSourceSchema } from "./candle-schemas.js"
import {
  type SeriesPlacement,
  type SeriesLine,
  type SeriesBand,
  type SeriesMarker,
} from "./results.js"
import { type z } from "zod"

export interface SeriesPlotView {
  readonly id: string
  readonly resultId: string | null
  readonly title: string
  readonly symbolId: string
  readonly source: z.infer<typeof candleSourceSchema>
  readonly timeframe: string
  readonly placement: SeriesPlacement
  readonly lines: readonly SeriesLine[]
  readonly bands: readonly SeriesBand[]
  readonly markers: readonly SeriesMarker[]
  readonly createdAt: string
}
