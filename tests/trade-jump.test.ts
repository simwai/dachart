import { describe, expect, it } from 'vitest'

import {
  TRADE_JUMP_MAX_BARS,
  tradeJumpRange,
  tradeJumpWindowMs,
} from '../apps/web/src/pine/trade-jump'
import { type TradeJumpTrade } from '../apps/web/src/pine/trade-jump-trade.interface.js'

// 1h bars over 400 bars: the set a jump clamps into.
const BAR_MS = 3_600_000
const FIRST_MS = 1_700_000_000_000
const candles = Array.from({ length: 400 }, (_, i) => ({ timeMs: FIRST_MS + i * BAR_MS }))
const LAST_END_MS = FIRST_MS + 400 * BAR_MS

function tradeAt(entryBar: number, spanBars: number): TradeJumpTrade {
  return {
    entryTimeMs: FIRST_MS + entryBar * BAR_MS,
    exitTimeMs: FIRST_MS + (entryBar + spanBars - 1) * BAR_MS,
  }
}

describe('tradeJumpWindowMs', () => {
  it('frames a short trade whole, with padding on both sides', () => {
    const trade = tradeAt(100, 5)
    const window = tradeJumpWindowMs(trade, BAR_MS)
    // 5-bar trade, pad = max(10, ceil(5/2)) = 10 bars each side.
    expect(window).toEqual({
      fromMs: trade.entryTimeMs - 10 * BAR_MS,
      toMs: trade.exitTimeMs + 11 * BAR_MS,
    })
  })

  it('centres a trade longer than the cap on its entry', () => {
    const trade = tradeAt(50, 400)
    const window = tradeJumpWindowMs(trade, BAR_MS)
    expect(window).not.toBeNull()
    if (window === null) {
      return
    }
    expect(window.toMs - window.fromMs).toBe(TRADE_JUMP_MAX_BARS * BAR_MS)
    expect(window.fromMs).toBeLessThanOrEqual(trade.entryTimeMs)
    expect(window.toMs).toBeGreaterThan(trade.entryTimeMs)
    // The entry sits in the middle of the window, not at an edge.
    expect(trade.entryTimeMs - window.fromMs).toBe(window.toMs - trade.entryTimeMs)
  })

  it('refuses a bar spacing that cannot frame anything', () => {
    expect(tradeJumpWindowMs(tradeAt(10, 2), 0)).toBeNull()
    expect(tradeJumpWindowMs(tradeAt(10, 2), -1)).toBeNull()
  })
})

describe('tradeJumpRange', () => {
  it('covers the entry and exit of a mid-set trade', () => {
    const trade = tradeAt(100, 5)
    const range = tradeJumpRange(trade, candles, BAR_MS)
    expect(range).not.toBeNull()
    if (range === null) {
      return
    }
    expect(range.from * 1000).toBeLessThanOrEqual(trade.entryTimeMs)
    expect(range.to * 1000).toBeGreaterThan(trade.exitTimeMs)
    expect(range.from * 1000).toBeGreaterThanOrEqual(FIRST_MS)
    expect(range.to * 1000).toBeLessThanOrEqual(LAST_END_MS)
  })

  it("shifts the window right at the set's start instead of shrinking it", () => {
    const trade = tradeAt(2, 5)
    const range = tradeJumpRange(trade, candles, BAR_MS)
    expect(range).not.toBeNull()
    if (range === null) {
      return
    }
    const wanted = tradeJumpWindowMs(trade, BAR_MS)
    expect(range.from).toBe(FIRST_MS / 1000)
    expect(range.to * 1000 - range.from * 1000).toBe((wanted?.toMs ?? 0) - (wanted?.fromMs ?? 0))
    expect(range.from * 1000).toBeLessThanOrEqual(trade.entryTimeMs)
  })

  it("shifts the window left at the set's end instead of shrinking it", () => {
    const trade = tradeAt(395, 5)
    const range = tradeJumpRange(trade, candles, BAR_MS)
    expect(range).not.toBeNull()
    if (range === null) {
      return
    }
    expect(range.to).toBe(LAST_END_MS / 1000)
    expect(range.to * 1000).toBeGreaterThan(trade.exitTimeMs)
    expect(range.from * 1000).toBeLessThanOrEqual(trade.entryTimeMs)
  })

  it('centres the entry when the trade outlasts the window cap', () => {
    const trade = tradeAt(100, 300)
    const range = tradeJumpRange(trade, candles, BAR_MS)
    expect(range).not.toBeNull()
    if (range === null) {
      return
    }
    expect(range.to - range.from).toBe((TRADE_JUMP_MAX_BARS * BAR_MS) / 1000)
    const entrySec = trade.entryTimeMs / 1000
    expect(entrySec - range.from).toBe(range.to - entrySec)
  })

  it('shows the whole set when the window is wider than the set', () => {
    const few = candles.slice(0, 8)
    const range = tradeJumpRange(tradeAt(3, 2), few, BAR_MS)
    expect(range).toEqual({ from: FIRST_MS / 1000, to: (FIRST_MS + 8 * BAR_MS) / 1000 })
  })

  it('returns null with nothing to frame', () => {
    expect(tradeJumpRange(tradeAt(1, 1), [], BAR_MS)).toBeNull()
    expect(tradeJumpRange(tradeAt(1, 1), candles, 0)).toBeNull()
  })
})
