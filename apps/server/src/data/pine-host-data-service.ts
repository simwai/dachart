import { timeframeMs } from '@dachart/shared/candle-helpers.js'
import { type Candle } from '@dachart/shared/candle.interface.js'
import {
  appTimeframeForPine,
  appSymbolForRequest,
  hostSeriesLimit,
  completedBarsOnly,
} from '@dachart/shared/pine-host-data.js'
import { type MissingSecurityRequest } from '@dachart/shared/missing-security-request.interface.js'
import { type PineHostData } from '@dachart/shared/pine-host-data-interface.interface.js'
import { type PineHostSecurity } from '@dachart/shared/pine-host-security.interface.js'
import { type PineCandle } from '@dachart/shared/pine-candle.interface.js'
import { CRYPTO_PAIR_SUFFIXES } from './pine-host-data.js'
import { type PineHostCandleSource } from './pine-host-candle-source.interface.js'
import { type PineHostChartContext } from './pine-host-chart-context.interface.js'
import { from } from 'super-result'

function looksLikeCryptoPair(appSymbol: string): boolean {
  return CRYPTO_PAIR_SUFFIXES.some((suffix) => appSymbol.endsWith(suffix))
}

function toPineCandles(candles: readonly Candle[]): readonly PineCandle[] {
  return candles.map((candle) => ({
    time: candle.timeMs,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
  }))
}

/**
 * Fetches the security series a Pine run asked for and did not get,
 * through the app's own candle store (CCXT/Bybit for crypto, Yahoo
 * for stocks). Resolution order per request: the chart's own symbol
 * keeps the chart's market; pair-shaped symbols try crypto first,
 * everything else tries stocks first, and the other market answers
 * only when the first returns nothing — a symbol is served by one
 * market, never merged from both. Whatever cannot be fetched stays
 * unsupplied, and the run's own warning remains the record of that.
 * Supplied bars are completed bars only, cut at the chart's horizon.
 */
export class PineHostDataService {
  private readonly _candles: PineHostCandleSource

  constructor(candles: PineHostCandleSource) {
    this._candles = candles
  }

  async fetchSecurities(
    requests: readonly MissingSecurityRequest[],
    chart: PineHostChartContext,
  ): Promise<PineHostData> {
    const securities: PineHostSecurity[] = []
    for (const request of requests) {
      const fetched = await from(this._fetchOne(request, chart))
      if (!fetched.ok || fetched.value === undefined) {
        continue
      }
      securities.push({
        symbol: request.symbol,
        timeframe: request.timeframe,
        candles: fetched.value,
      })
    }
    return { securities }
  }

  private async _fetchOne(
    request: MissingSecurityRequest,
    chart: PineHostChartContext,
  ): Promise<readonly PineCandle[] | undefined> {
    const appTimeframe = appTimeframeForPine(request.timeframe)
    if (appTimeframe === undefined) {
      return undefined
    }
    const step = timeframeMs(appTimeframe)
    if (step === undefined) {
      return undefined
    }
    const appSymbol = appSymbolForRequest(request.symbol)
    const chartSpanMs = Math.max(0, chart.lastTimeMs - chart.firstTimeMs)
    const limit = hostSeriesLimit(chartSpanMs, step)
    const horizonEndMs = chart.lastTimeMs + (timeframeMs(chart.timeframe) ?? 0)

    const chartIsStock = chart.source === undefined || chart.source === 'yahoo'
    const isChartSymbol = appSymbol === chart.symbolId
    const attempts: ReadonlyArray<'crypto' | 'stock'> = isChartSymbol
      ? [chartIsStock ? 'stock' : 'crypto']
      : looksLikeCryptoPair(appSymbol)
        ? ['crypto', 'stock']
        : ['stock', 'crypto']

    for (const market of attempts) {
      // The store speaks Result already; from() would nest it.
      const outcome =
        market === 'crypto'
          ? await this._candles.cryptoHistory(
              appSymbol,
              appTimeframe,
              limit,
              isChartSymbol && !chartIsStock ? chart.source : undefined,
            )
          : await this._candles.stockHistory(appSymbol, appTimeframe, limit)
      if (!outcome.ok || outcome.value.length === 0) {
        continue
      }
      const completed = completedBarsOnly(toPineCandles(outcome.value), step, horizonEndMs)
      if (completed.length > 0) {
        return completed
      }
    }
    return undefined
  }
}
