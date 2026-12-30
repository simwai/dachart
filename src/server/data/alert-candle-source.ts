import { type Candle } from "../../shared/candle.js"
import { type Result } from "super-result"

export interface AlertCandleSource {
  cryptoHistory(
    symbolId: string,
    timeframe: string,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>>
}
