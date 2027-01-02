import { type CandleSeriesResponse } from '@dachart/shared/candle-series-response.interface.js'
import { type Result } from 'super-result'

/** One candles-endpoint read; injectable so the resolution logic is testable without a network. */
export type CandleSeriesFetch = (
  path: string,
  token: string | undefined,
) => Promise<Result<CandleSeriesResponse, Error>>
