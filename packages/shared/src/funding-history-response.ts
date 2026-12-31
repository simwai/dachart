import { type FundingRatePoint } from "./api-types.js"

export interface FundingHistoryResponse {
  readonly symbolId: string
  readonly points: readonly FundingRatePoint[]
}
