import { type PineCandle } from './pine-candle.interface.js'

/** One security series the host fetched for a run, keyed exactly as the script asked for it. */
export interface PineHostSecurity {
  /** The symbol spelling the script requested ("NASDAQ:AAPL"), not the app's symbol id. */
  readonly symbol: string
  /** The Pine timeframe spelling the script requested ("D", "240"). */
  readonly timeframe: string
  readonly candles: readonly PineCandle[]
}
