import type { Candle } from './candle.interface.js'

export function toHeikinAshi(candles: readonly Candle[]): Candle[] {
  const result: Candle[] = []
  let prevOpen = 0
  let prevClose = 0
  for (const [index, candle] of candles.entries()) {
    const haClose = (candle.open + candle.high + candle.low + candle.close) / 4
    const haOpen = index === 0 ? (candle.open + candle.close) / 2 : (prevOpen + prevClose) / 2
    result.push({
      ...candle,
      open: haOpen,
      high: Math.max(candle.high, haOpen, haClose),
      low: Math.min(candle.low, haOpen, haClose),
      close: haClose,
    })
    prevOpen = haOpen
    prevClose = haClose
  }
  return result
}
