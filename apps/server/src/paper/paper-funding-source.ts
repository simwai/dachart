import { type FundingRatePoint } from '@dachart/shared/api-types.js'
import { type CandleSource } from '@dachart/shared/candle-schemas.js'
import { type Result } from 'super-result'

export interface PaperFundingSource {
  history(
    symbolId: string,
    sinceMs: number,
    untilMs: number,
    source: CandleSource,
  ): Promise<Result<readonly FundingRatePoint[], Error>>
}
