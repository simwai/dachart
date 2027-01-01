// The web half of the Pine host-data two-pass: after a first run
// reports the security series it was never supplied, this fetches
// exactly those through the candles API and returns them ready for
// the re-run. The market resolution mirrors the server service
// (pine-host-data.ts) by symbol shape — pair-shaped symbols try the
// crypto endpoint first, everything else the stock endpoint, and
// the other market answers only when the first returns nothing. The
// store cannot know the chart pane's feed, so shape is what it has;
// the server paths, which know the feed, resolve exactly.
import { from, type Result } from 'super-result'

import { candleSeriesResponseSchema } from '@dachart/shared/api-types.js'
import { type CandleSeriesResponse } from '@dachart/shared/candle-series-response.interface.js'
import { timeframeMs } from '@dachart/shared/candle-helpers.js'
import { type Candle } from '@dachart/shared/candle.interface.js'
import { type PineHostData } from '@dachart/shared/pine-host-data-interface.interface.js'
import { type PineHostSecurity } from '@dachart/shared/pine-host-security.interface.js'
import { type PineRunRequest } from '@dachart/shared/pine-run-request.interface.js'
import {
  appSymbolForRequest,
  appTimeframeForPine,
  completedBarsOnly,
  hostSeriesLimit,
  parseMissingSecurities,
} from '@dachart/shared/pine-host-data.js'
import { getJson } from '../api/http-client'

/** One candles-endpoint read; injectable so the resolution logic is testable without a network. */
export type CandleSeriesFetch = (
  path: string,
  token: string | undefined,
) => Promise<Result<CandleSeriesResponse, Error>>

const defaultFetch: CandleSeriesFetch = (path, token) =>
  getJson(path, candleSeriesResponseSchema, token)

const CRYPTO_PAIR_SUFFIXES: readonly string[] = ['USDT', 'USDC', 'PERP']

function looksLikeCryptoPair(appSymbol: string): boolean {
  return CRYPTO_PAIR_SUFFIXES.some((suffix) => appSymbol.endsWith(suffix))
}

export function hostSeriesPath(
  market: 'crypto' | 'stock',
  appSymbol: string,
  appTimeframe: string,
  limit: number,
): string {
  const query =
    `symbolId=${encodeURIComponent(appSymbol)}` +
    `&timeframe=${encodeURIComponent(appTimeframe)}&limit=${limit}`
  return market === 'crypto' ? `/candles/crypto?${query}` : `/candles/stock?${query}`
}

/**
 * Fetch every security series the first run's warnings name. A
 * series that cannot be fetched stays unsupplied — the re-run (when
 * anything at all was fetched) or the first run keeps the warning
 * that says so.
 */
export async function fetchPineHostData(
  request: PineRunRequest,
  warnings: readonly string[],
  token: string | undefined,
  fetchSeries: CandleSeriesFetch = defaultFetch,
): Promise<PineHostData> {
  const missing = parseMissingSecurities(warnings)
  const first = request.candles[0]
  const last = request.candles[request.candles.length - 1]
  if (missing.length === 0 || first === undefined || last === undefined) {
    return { securities: [] }
  }
  const chartStep = timeframeMsFromPine(request.timeframe)
  const horizonEndMs = last.time + chartStep
  const chartSpanMs = Math.max(0, last.time - first.time)
  const securities: PineHostSecurity[] = []
  for (const entry of missing) {
    const fetched = await from(fetchOne(entry, chartSpanMs, horizonEndMs, token, fetchSeries))
    if (!fetched.ok || fetched.value === undefined) {
      continue
    }
    securities.push({ symbol: entry.symbol, timeframe: entry.timeframe, candles: fetched.value })
  }
  return { securities }
}

/** The chart's own step in ms, from its Pine timeframe spelling. */
function timeframeMsFromPine(pineTimeframe: string): number {
  const app = appTimeframeForPine(pineTimeframe)
  return (app !== undefined ? timeframeMs(app) : undefined) ?? 0
}

type HostCandles = PineHostSecurity['candles']

async function fetchOne(
  entry: { readonly symbol: string; readonly timeframe: string },
  chartSpanMs: number,
  horizonEndMs: number,
  token: string | undefined,
  fetchSeries: CandleSeriesFetch,
): Promise<HostCandles | undefined> {
  const appTimeframe = appTimeframeForPine(entry.timeframe)
  if (appTimeframe === undefined) {
    return undefined
  }
  const step = timeframeMs(appTimeframe)
  if (step === undefined) {
    return undefined
  }
  const appSymbol = appSymbolForRequest(entry.symbol)
  const limit = hostSeriesLimit(chartSpanMs, step)
  const attempts: readonly ('crypto' | 'stock')[] = looksLikeCryptoPair(appSymbol)
    ? ['crypto', 'stock']
    : ['stock', 'crypto']
  for (const market of attempts) {
    // The fetcher speaks Result already; from() would nest it.
    const outcome = await fetchSeries(hostSeriesPath(market, appSymbol, appTimeframe, limit), token)
    if (!outcome.ok || outcome.value.candles.length === 0) {
      continue
    }
    const completed = completedBarsOnly(outcome.value.candles.map(toPineCandle), step, horizonEndMs)
    if (completed.length > 0) {
      return completed
    }
  }
  return undefined
}

function toPineCandle(candle: Candle): PineHostSecurity['candles'][number] {
  return {
    time: candle.timeMs,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
  }
}
