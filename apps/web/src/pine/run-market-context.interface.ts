/**
 * The market a run traded, in the server's vocabulary: the candle
 * source id (`candle.source`, e.g. 'bybit') and the symbol id
 * without any exchange prefix (`candle.symbol_id`). The upload
 * maps a finished run onto this once, at the upload site, from the
 * run's own candles — the record's own fields only carry the
 * source for funding-served markets, the candles always carry
 * both.
 */
export interface RunMarketContext {
  readonly exchange: string
  readonly symbolId: string
}
