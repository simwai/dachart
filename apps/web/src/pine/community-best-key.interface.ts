/**
 * The key a Community Best champion reigns under: one script on
 * one market at one timeframe. `exchange` is the candle source id
 * ('bybit', 'binance', …), `symbolId` the symbol without an
 * exchange prefix, and `timeframe` the app spelling ('1h') — the
 * same spelling the run upload keys its history entries by.
 */
export interface CommunityBestKey {
  readonly scriptKey: string
  readonly exchange: string
  readonly symbolId: string
  readonly timeframe: string
}

/** The cache spelling of a key: one string per champion slot. */
export function communityBestKeyString(key: CommunityBestKey): string {
  return `${key.scriptKey}|${key.exchange}|${key.symbolId}|${key.timeframe}`
}
