// One timeseries range request against the Databento Historical API.
export interface DatabentoRangeRequest {
  // A continuous symbol in Databento's own symbology, e.g. 'ES.c.0'.
  readonly symbol: string
  // 'ohlcv-1m' | 'ohlcv-1h' | 'ohlcv-1d'
  readonly schema: string
  readonly startMs: number
  // Exclusive, as the Historical API's range end is.
  readonly endMs: number
}
