import { type FundingRatePoint } from "../../shared/api-types.js"
import { type CandleSource } from "../../shared/candle.js"
import { type Result } from "super-result"

export interface PaperFundingSource {
  history(
    symbolId: string,
    sinceMs: number,
    untilMs: number,
    source: CandleSource,
  ): Promise<Result<readonly FundingRatePoint[], Error>>
}
