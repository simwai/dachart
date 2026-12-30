import type { VisibleTimeRange } from "./pane-range"

/**
 * Where a tester trade lives in time: the two instants the jump
 * needs, in epoch milliseconds (the trade view's own units).
 */
export interface TradeJumpTrade {
  readonly entryTimeMs: number
  readonly exitTimeMs: number
}

/**
 * The widest window a trade jump asks for, in bars. A trade longer
 * than the cap cannot be shown whole without shrinking it into
 * illegibility, so the jump centres on its entry instead — the
 * entry is the moment the row names, and TradingView's trade jump
 * behaves the same way.
 */
export const TRADE_JUMP_MAX_BARS = 200

// Context the jump keeps around a short trade on each side, in
// bars, before the trade's own span is even counted.
const MIN_PAD_BARS = 10

export interface TradeJumpWindowMs {
  readonly fromMs: number
  readonly toMs: number
}

/**
 * The window a jump to this trade wants, before any clamping to
 * the loaded bars: the whole trade plus padding while it fits the
 * cap, an entry-centred cap-sized window once it does not. Null
 * for a bar spacing that cannot frame anything.
 */
export function tradeJumpWindowMs(trade: TradeJumpTrade, barMs: number): TradeJumpWindowMs | null {
  if (!(barMs > 0)) {
    return null
  }
  const spanBars = Math.max(1, Math.round((trade.exitTimeMs - trade.entryTimeMs) / barMs) + 1)
  const padBars = Math.max(MIN_PAD_BARS, Math.ceil(spanBars / 2))
  if (spanBars + 2 * padBars <= TRADE_JUMP_MAX_BARS) {
    return {
      fromMs: trade.entryTimeMs - padBars * barMs,
      toMs: trade.exitTimeMs + (padBars + 1) * barMs,
    }
  }
  const beforeBars = Math.floor(TRADE_JUMP_MAX_BARS / 2)
  return {
    fromMs: trade.entryTimeMs - beforeBars * barMs,
    toMs: trade.entryTimeMs + (TRADE_JUMP_MAX_BARS - beforeBars) * barMs,
  }
}

/**
 * The visible range a jump to this trade lands on, in epoch
 * seconds (the pane stack's range currency): the wanted window
 * shifted — never shrunk — into the candle set's extent, so the
 * entry bar is on screen whenever the set holds it at all. A
 * window wider than the whole set shows the whole set. Null when
 * there is nothing to frame (no candles, no bar spacing).
 */
export function tradeJumpRange(
  trade: TradeJumpTrade,
  candles: readonly { readonly timeMs: number }[],
  barMs: number,
): VisibleTimeRange | null {
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (first === undefined || last === undefined) {
    return null
  }
  const window = tradeJumpWindowMs(trade, barMs)
  if (window === null) {
    return null
  }
  const firstMs = first.timeMs
  const lastEndMs = last.timeMs + barMs
  let { fromMs, toMs } = window
  if (toMs - fromMs >= lastEndMs - firstMs) {
    return { from: firstMs / 1000, to: lastEndMs / 1000 }
  }
  if (fromMs < firstMs) {
    toMs += firstMs - fromMs
    fromMs = firstMs
  }
  if (toMs > lastEndMs) {
    fromMs -= toMs - lastEndMs
    toMs = lastEndMs
  }
  return { from: fromMs / 1000, to: toMs / 1000 }
}
