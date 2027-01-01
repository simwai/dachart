import { describe, expect, it } from 'vitest'

import { type PineCandle } from '../packages/shared/src/pine-candle.interface.js'
import { type PineTradeView } from '../packages/shared/src/pine-trade-view.interface.js'
import { computeTradeExcursions, tradeExcursion } from '../packages/shared/src/trade-excursions.js'
import { type TradeExcursionInput } from '../packages/shared/src/trade-excursion-input.interface.js'

function candle(time: number, high: number, low: number): PineCandle {
  return { time, open: low, high, low, close: high, volume: 1 }
}

// An irregular series on purpose: the gap between bar 1 and bar 2
// (two missing hours) is what real feeds look like, and bar 4
// carries the wildest extremes of the series — outside every
// closed trade below, so a scan that runs one bar too far fails.
const CANDLES: readonly PineCandle[] = [
  candle(0, 102, 99),
  candle(3_600_000, 105, 95),
  candle(10_800_000, 112, 101),
  candle(14_400_000, 108, 103),
  candle(18_000_000, 130, 90),
]

function closedTrade(overrides: Partial<PineTradeView> = {}): PineTradeView {
  return {
    id: 't-1',
    direction: 'long',
    entryTimeMs: 0,
    entryPrice: 100,
    exitTimeMs: 14_400_000,
    exitPrice: 105,
    qty: 1,
    pnl: 5,
    entryBarIndex: 0,
    exitBarIndex: 3,
    ...overrides,
  }
}

describe('tradeExcursion', () => {
  it('reads a long trade’s extremes from the bars it was open, entry and exit bars included', () => {
    const excursion = tradeExcursion(closedTrade({ qty: 2 }), CANDLES)
    // Highest high inside bars 0..3 is bar 2's 112, lowest low is
    // bar 1's 95; bar 4's 130/90 are after the exit and excluded.
    expect(excursion?.mfe).toBe(24)
    expect(excursion?.mae).toBe(-10)
    // Percent base is the money tied up at entry: 2 * 100.
    expect(excursion?.mfePct).toBe(12)
    expect(excursion?.maePct).toBe(-5)
  })

  it('mirrors the extremes for a short trade', () => {
    const excursion = tradeExcursion(closedTrade({ direction: 'short', qty: 3 }), CANDLES)
    // A short profits from the fall to bar 1's low of 95 and is hurt
    // by the rise to bar 2's high of 112.
    expect(excursion?.mfe).toBe(15)
    expect(excursion?.mae).toBe(-36)
    expect(excursion?.mfePct).toBe(5)
    expect(excursion?.maePct).toBe(-12)
  })

  it('uses only the single bar of a trade that opens and closes on it', () => {
    const excursion = tradeExcursion(
      closedTrade({
        entryTimeMs: 10_800_000,
        exitTimeMs: 10_800_000,
        entryBarIndex: 2,
        exitBarIndex: 2,
      }),
      CANDLES,
    )
    expect(excursion?.mfe).toBe(12)
    // Bar 2's low of 101 never went under the entry of 100, so the
    // adverse side clamps to zero instead of reporting a gain.
    expect(excursion?.mae).toBe(0)
  })

  it('clamps the favourable side to zero for a trade that only ever ran against its side', () => {
    const excursion = tradeExcursion(
      closedTrade({
        entryPrice: 112,
        entryTimeMs: 10_800_000,
        exitTimeMs: 10_800_000,
        entryBarIndex: 2,
        exitBarIndex: 2,
      }),
      CANDLES,
    )
    expect(excursion?.mfe).toBe(0)
    expect(excursion?.mae).toBe(-11)
  })

  it('runs a still-open trade’s excursion to the last bar of the series', () => {
    const open: TradeExcursionInput = {
      direction: 'long',
      entryPrice: 100,
      qty: 1,
      entryTimeMs: 0,
      entryBarIndex: 0,
    }
    const excursion = tradeExcursion(open, CANDLES)
    // No exit: bar 4 is inside this reading, unlike the closed ones.
    expect(excursion?.mfe).toBe(30)
    expect(excursion?.mae).toBe(-10)
  })

  it('locates the bars by timestamp when the run recorded no bar indices', () => {
    const excursion = tradeExcursion(
      closedTrade({ entryBarIndex: undefined, exitBarIndex: undefined, entryTimeMs: 10_800_000 }),
      CANDLES,
    )
    expect(excursion?.mfe).toBe(12)
    expect(excursion?.mae).toBe(0)
  })

  it('trusts the timestamp over a recorded index that points at another bar', () => {
    const excursion = tradeExcursion(
      closedTrade({ entryBarIndex: 0, exitBarIndex: 0, entryTimeMs: 10_800_000 }),
      CANDLES,
    )
    // Index 0 sits under a different timestamp, so the time decides:
    // the span is bars 2..3, not 0..3 (which would read MAE −5).
    expect(excursion?.mfe).toBe(12)
    expect(excursion?.mae).toBe(0)
  })

  it('stays absent when the entry bar cannot be located at all', () => {
    const excursion = tradeExcursion(
      closedTrade({ entryBarIndex: undefined, entryTimeMs: 999_999 }),
      CANDLES,
    )
    expect(excursion).toBeUndefined()
  })

  it('stays absent when the exit bar precedes the entry bar', () => {
    const excursion = tradeExcursion(
      closedTrade({ entryBarIndex: 3, exitBarIndex: 0, entryTimeMs: 14_400_000, exitTimeMs: 0 }),
      CANDLES,
    )
    expect(excursion).toBeUndefined()
  })

  it('reports zero money and no percent for a zero-quantity trade', () => {
    const excursion = tradeExcursion(closedTrade({ qty: 0 }), CANDLES)
    expect(excursion?.mfe).toBe(0)
    expect(excursion?.mae).toBe(0)
    expect(excursion?.mfePct).toBeUndefined()
    expect(excursion?.maePct).toBeUndefined()
  })
})

describe('computeTradeExcursions', () => {
  it('keys the readings by the trade objects and skips the unlocatable ones', () => {
    const located = closedTrade()
    const lost = closedTrade({ id: 't-2', entryBarIndex: undefined, entryTimeMs: 999_999 })
    const excursions = computeTradeExcursions([located, lost], CANDLES)
    expect(excursions.get(located)?.mfe).toBe(12)
    expect(excursions.has(lost)).toBe(false)
  })

  it('is empty without candles', () => {
    expect(computeTradeExcursions([closedTrade()], undefined).size).toBe(0)
    expect(computeTradeExcursions([closedTrade()], []).size).toBe(0)
  })
})
