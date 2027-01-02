import { type PineCandle } from './pine-candle.interface.js'

import { type PineTradeView } from './pine-trade-view.interface.js'

import { type TradeExcursionInput } from './trade-excursion-input.interface.js'

import { type TradeExcursion } from './trade-excursion.interface.js'

function barIndexByTime(candles: readonly PineCandle[]): Map<number, number> {
  const indexByTime = new Map<number, number>()
  for (const [index, candle] of candles.entries()) {
    indexByTime.set(candle.time, index)
  }
  return indexByTime
}

// The bar a trade endpoint sits on. The recorded index wins when the
// candle under it carries the endpoint's own timestamp; otherwise
// the timestamp itself decides. When neither agrees there is no
// honest bar: the trade markers resolve the same way for a purely
// visual anchor and may fall back to the raw index, but a money
// figure may not guess, so the excursion stays absent instead.
function resolveBarIndex(
  candles: readonly PineCandle[],
  indexByTime: ReadonlyMap<number, number>,
  barIndex: number | undefined,
  timeMs: number,
): number | undefined {
  if (barIndex !== undefined && candles[barIndex]?.time === timeMs) {
    return barIndex
  }
  return indexByTime.get(timeMs)
}

/**
 * One trade's excursion over the bars it was open: the entry bar
 * through the exit bar, never beyond it — a later bar's extreme
 * happened after the position closed and is not the trade's
 * excursion. The reading is candle-derived by construction (the
 * bars' highs and lows, not tick prices), which is how the tester
 * labels it. Absent when the trade's bars cannot be located in the
 * series, so the display shows a dash rather than a wrong figure.
 */
export function tradeExcursion(
  input: TradeExcursionInput,
  candles: readonly PineCandle[],
  indexByTime?: ReadonlyMap<number, number>,
): TradeExcursion | undefined {
  if (candles.length === 0) {
    return undefined
  }
  const byTime = indexByTime ?? barIndexByTime(candles)
  const from = resolveBarIndex(candles, byTime, input.entryBarIndex, input.entryTimeMs)
  if (from === undefined) {
    return undefined
  }
  // A still-open trade has no exit bar yet: its excursion runs to
  // the last bar the series has, the same mark the open P&L uses.
  const to =
    input.exitTimeMs === undefined
      ? candles.length - 1
      : resolveBarIndex(candles, byTime, input.exitBarIndex, input.exitTimeMs)
  if (to === undefined || to < from) {
    return undefined
  }
  let highest = Number.NEGATIVE_INFINITY
  let lowest = Number.POSITIVE_INFINITY
  for (let index = from; index <= to; index += 1) {
    const candle = candles[index] as PineCandle
    if (candle.high > highest) {
      highest = candle.high
    }
    if (candle.low < lowest) {
      lowest = candle.low
    }
  }
  const size = Math.abs(input.qty)
  const favourable =
    input.direction === 'long'
      ? (highest - input.entryPrice) * size
      : (input.entryPrice - lowest) * size
  const adverse =
    input.direction === 'long'
      ? (lowest - input.entryPrice) * size
      : (input.entryPrice - highest) * size
  // A trade that never ran against its side has no adverse
  // excursion, not a positive one (and mirror-wise for favourable):
  // both figures clamp at zero so the pair always reads as gains
  // and drawdowns, never as each other's sign. The comparisons
  // (not Math.max/min) also keep a zero-size trade at a clean 0
  // instead of the -0 the multiplication would hand back.
  const mfe = favourable > 0 ? favourable : 0
  const mae = adverse < 0 ? adverse : 0
  // The percent base is the money the trade tied up at entry — the
  // same base the tester's per-trade return divides by.
  const notional = Math.abs(input.qty * input.entryPrice)
  return {
    mfe,
    mae,
    mfePct: notional > 0 ? (mfe / notional) * 100 : undefined,
    maePct: notional > 0 ? (mae / notional) * 100 : undefined,
  }
}

/**
 * The excursions of a run's closed trades, keyed by the trade object
 * itself (the tester's shown rows are slices of the same objects,
 * so identity survives slicing where a row index would not).
 * Trades whose bars cannot be located are simply absent.
 */
export function computeTradeExcursions(
  trades: readonly PineTradeView[],
  candles: readonly PineCandle[] | undefined,
): Map<PineTradeView, TradeExcursion> {
  const excursions = new Map<PineTradeView, TradeExcursion>()
  if (candles === undefined || candles.length === 0) {
    return excursions
  }
  const byTime = barIndexByTime(candles)
  for (const trade of trades) {
    const excursion = tradeExcursion(trade, candles, byTime)
    if (excursion !== undefined) {
      excursions.set(trade, excursion)
    }
  }
  return excursions
}
