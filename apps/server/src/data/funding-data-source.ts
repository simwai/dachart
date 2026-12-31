import { type FundingRatePoint } from "@dachart/shared/api-types.js"
import { type Result } from "super-result"

export interface FundingDataSource {
  fetchFundingHistory(
    symbolId: string,
    sinceMs: number,
    untilMs: number,
  ): Promise<Result<readonly FundingRatePoint[], Error>>
}
