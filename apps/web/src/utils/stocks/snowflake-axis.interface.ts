import { type StockScoreDimensionResult } from '@dachart/shared/stock-score-dimension-result.interface.js'
import { type SnowflakePoint } from './snowflake-point.interface.js'

export interface SnowflakeAxis {
  readonly dimension: StockScoreDimensionResult
  readonly fill: number | undefined
  readonly outerPoint: SnowflakePoint
  readonly point: SnowflakePoint | undefined
  readonly labelPoint: SnowflakePoint
}
