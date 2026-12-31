import { timeframeMs } from '@dachart/shared/candle-helpers.js'

// DaChart timeframe -> v20 granularity, for exactly the ladder steps
// v20 serves natively. The remaining steps (3m, 2h, 3h, 6h, 12h) are
// absent on purpose: the adapter answers them with an error, never
// with an aggregation dressed up as the requested timeframe -- a
// missing mapping here is the honest "not served" signal.
const GRANULARITY_BY_TIMEFRAME: Readonly<Record<string, string>> = {
  '1m': 'M1',
  '5m': 'M5',
  '15m': 'M15',
  '30m': 'M30',
  '1h': 'H1',
  '4h': 'H4',
  '1d': 'D',
  '1w': 'W',
  '1M': 'M',
}

export function oandaGranularityForTimeframe(timeframe: string): string | undefined {
  return GRANULARITY_BY_TIMEFRAME[timeframe]
}

// The end of the bar that starts at timeMs, for the closed-candle
// rule. Every served step except the calendar month is a fixed
// duration; the month steps to the first of the next UTC month,
// matching the UTC alignment the client requests for calendar
// granularities.
export function oandaWindowEndMs(timeMs: number, timeframe: string): number {
  if (timeframe === '1M') {
    const start = new Date(timeMs)
    return Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)
  }
  const step = timeframeMs(timeframe)
  return step === undefined ? timeMs : timeMs + step
}
