import { type Candle } from '@dachart/shared/candle.interface.js'
import { type Result } from 'super-result'

export interface AlertCandleSource {
  cryptoHistory(
    symbolId: string,
    timeframe: string,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>>
}
