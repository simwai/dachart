// Heikin Ashi transform: a pure function over the frozen Candle shape.
// The output keeps every field of the input bar (symbol, timeframe, source,
// volume) and replaces only the OHLC values with their Heikin Ashi
// counterparts, so the chart layer treats both series identically.
//
//   haClose = (open + high + low + close) / 4
//   haOpen  = (previous haOpen + previous haClose) / 2   (first bar: (open + close) / 2)
//   haHigh  = max(high, haOpen, haClose)
//   haLow   = min(low, haOpen, haClose)

import type { Candle } from "./candle.js";

export function toHeikinAshi(candles: readonly Candle[]): Candle[] {
  const result: Candle[] = [];
  let prevOpen = 0;
  let prevClose = 0;
  for (const [index, candle] of candles.entries()) {
    const haClose = (candle.open + candle.high + candle.low + candle.close) / 4;
    const haOpen = index === 0 ? (candle.open + candle.close) / 2 : (prevOpen + prevClose) / 2;
    result.push({
      ...candle,
      open: haOpen,
      high: Math.max(candle.high, haOpen, haClose),
      low: Math.min(candle.low, haOpen, haClose),
      close: haClose,
    });
    prevOpen = haOpen;
    prevClose = haClose;
  }
  return result;
}
