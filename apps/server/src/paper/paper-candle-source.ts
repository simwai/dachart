import { type CandleSource, type Candle } from "@dachart/shared/candle.js"
import { type Result } from "super-result"

export interface PaperCandleSource {
  cryptoHistory(
    symbolId: string,
    timeframe: string,
    limit: number,
    source: CandleSource,
  ): Promise<Result<readonly Candle[], Error>>
}
