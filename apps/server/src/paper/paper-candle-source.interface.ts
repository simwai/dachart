import { type CandleSource } from '@dachart/shared/candle-schemas.js'
import { type Candle } from '@dachart/shared/candle.interface.js'
import { type Result } from 'super-result'

export interface PaperCandleSource {
  cryptoHistory(
    symbolId: string,
    timeframe: string,
    limit: number,
    source: CandleSource,
  ): Promise<Result<readonly Candle[], Error>>
}
