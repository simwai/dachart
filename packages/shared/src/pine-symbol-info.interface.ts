/**
 * The instrument facts a host can declare for a Pine run — the
 * `syminfo.*` fields the engine cannot learn from OHLCV bars. Every
 * field is optional; an absent field keeps the engine's own default
 * (mintick 0.01, type 'stock', empty currencies), which is wrong for
 * whole instrument classes — a JPY forex pair's tick is 0.001, and a
 * crypto pair's base currency is the pair's left half, not ''.
 */
export interface PineSymbolInfo {
  readonly mintick?: number
  readonly type?: string
  readonly currency?: string
  readonly basecurrency?: string
  readonly description?: string
  readonly pointvalue?: number
  readonly timezone?: string
}
