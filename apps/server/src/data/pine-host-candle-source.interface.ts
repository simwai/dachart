import { type CandleSource } from '@dachart/shared/candle-schemas.js'
import { type Candle } from '@dachart/shared/candle.interface.js'
import { type Result } from 'super-result'

/** The slice of the candle store the host-data service reads through. */
export interface PineHostCandleSource {
  cryptoHistory(
    symbolId: string,
    timeframe: string,
    limit: number,
    source?: CandleSource,
  ): Promise<Result<readonly Candle[], Error>>
  stockHistory(
    symbolId: string,
    timeframe: string,
    limit?: number,
  ): Promise<Result<readonly Candle[], Error>>
}
