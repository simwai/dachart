// One candle as the v20 port returns it: mid-price OHLC, the bar's
// volume (tick count on OANDA, the only volume the feed has), and the
// upstream `complete` flag carried through untouched. The flag is
// data, not a detail to drop at the boundary: the closed-candle rule
// lives in the adapter, and it can only enforce the rule if the port
// hands the flag over.
export interface OandaRawCandle {
  readonly timeMs: number
  readonly complete: boolean
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
  readonly volume: number
}
