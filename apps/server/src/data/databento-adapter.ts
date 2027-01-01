import { err, ok, type Result } from 'super-result'

import { resampleCandles, timeframeMs } from '@dachart/shared/candle-helpers.js'
import { type Candle } from '@dachart/shared/candle.interface.js'
import { type CandleSource } from '@dachart/shared/candle-schemas.js'
import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'

import { withRetries } from './async-helpers.js'
import type { DatabentoAdapterConfig } from './databento-adapter-config.interface.js'
import type { DatabentoOhlcvBar } from './databento-ohlcv-bar.interface.js'
import { databentoContinuousSymbol, DATABENTO_INSTRUMENTS } from './databento-instruments.js'
import type { MarketDataAdapter } from './market-data-adapter.interface.js'
import { rankSymbolHits } from './symbol-matching.js'

const CALL_TIMEOUT_MS = 30_000

const MAX_ATTEMPTS = 3

const RETRY_DELAY_MS = 500

const DEFAULT_LIMIT = 500

// Ladder steps Databento has no OHLCV schema for, built by aggregating
// the next-lower native schema (the Bybit and Yahoo adapters do the
// same for their gaps). Calendar steps stay unserved: Databento has
// no weekly or monthly OHLCV schema, and resampleCandles never builds
// calendar buckets, so a 1w request errs instead of serving a
// daily-built approximation under a weekly label.
const AGGREGATED_FROM: Readonly<Record<string, string>> = {
  '3m': '1m',
  '5m': '1m',
  '15m': '1m',
  '30m': '1m',
  '2h': '1h',
  '3h': '1h',
  '4h': '1h',
  '6h': '1h',
  '12h': '1h',
}

const NATIVE_TIMEFRAMES: readonly string[] = ['1m', '1h', '1d']

// The served ladder steps, in ladder order (the error messages list
// them, and a reader should meet them the way the chart menu does).
export const DATABENTO_SERVED_TIMEFRAMES: readonly string[] = [
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '3h',
  '4h',
  '6h',
  '12h',
  '1d',
]

// The native timeframe a request is fetched at, or undefined when
// Databento cannot serve the requested ladder step at all.
export function nativeDatabentoTimeframe(timeframe: string): string | undefined {
  if (NATIVE_TIMEFRAMES.includes(timeframe)) {
    return timeframe
  }
  return AGGREGATED_FROM[timeframe]
}

export function databentoSchemaFor(nativeTimeframe: string): string {
  return `ohlcv-${nativeTimeframe}`
}

// How far back a fetch window reaches beyond the bars it must yield:
// CME futures do not trade around the clock (a daily maintenance
// break, weekends, holidays), so a window of exactly N bar-widths
// holds fewer than N bars. The surplus is calendar slack, not extra
// data -- the result is always sliced back to the newest N bars.
const WINDOW_ALLOWANCE = 1.6

export function databentoCandlesForTimeframe(
  nativeBars: readonly DatabentoOhlcvBar[],
  symbolId: string,
  timeframe: string,
  nativeTimeframe: string,
): readonly Candle[] {
  const native: Candle[] = nativeBars.map((bar) => ({
    timeMs: bar.timeMs,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
    symbolId,
    timeframe: nativeTimeframe,
    source: 'databento',
  }))
  return nativeTimeframe === timeframe ? native : resampleCandles(native, timeframe)
}

export class DatabentoAdapter implements MarketDataAdapter {
  readonly source: CandleSource = 'databento'

  private readonly _config: DatabentoAdapterConfig

  constructor(config: DatabentoAdapterConfig) {
    this._config = config
  }

  async searchSymbols(query: string, limit: number): Promise<Result<readonly SymbolHit[], Error>> {
    // A bring-your-own-key source stays silent in global search until
    // the user has connected a key: listing futures the chart then
    // refuses to load would be a promise the source cannot keep.
    const apiKey = await this._config.apiKeyProvider()
    if (apiKey === undefined || apiKey.length === 0) {
      return ok([])
    }
    const hits: SymbolHit[] = DATABENTO_INSTRUMENTS.map((instrument) => ({
      symbolId: instrument.symbolId,
      source: 'databento',
      label: `${instrument.symbolId} · ${instrument.name} Futures (front month)`,
      sourceName: 'Databento',
    }))
    return ok(rankSymbolHits(hits, query).slice(0, limit))
  }

  async fetchCandles(
    symbolId: string,
    timeframe: string,
    limit?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const plan = this._plan(symbolId, timeframe)
    if (!plan.ok) {
      return plan
    }
    const wanted = limit ?? DEFAULT_LIMIT
    const nowMs = this._config.nowMs()
    const nativeWanted = wanted * plan.value.ratio
    const windowMs = Math.ceil(nativeWanted * plan.value.nativeStepMs * WINDOW_ALLOWANCE)
    const bars = await this._fetchNative(
      plan.value.symbol,
      plan.value.schema,
      nowMs - windowMs,
      nowMs,
    )
    if (!bars.ok) {
      return bars
    }
    // Closed candles only: the bar whose interval is still running at
    // request time is dropped before any aggregation, so an
    // aggregated bucket is never built partly from a forming bar.
    const closed = bars.value.filter((bar) => bar.timeMs + plan.value.nativeStepMs <= nowMs)
    const candles = databentoCandlesForTimeframe(closed, symbolId, timeframe, plan.value.native)
    return ok(candles.slice(-wanted))
  }

  async fetchCandlesBefore(
    symbolId: string,
    timeframe: string,
    endMs: number,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const plan = this._plan(symbolId, timeframe)
    if (!plan.ok) {
      return plan
    }
    const nativeWanted = limit * plan.value.ratio
    const windowMs = Math.ceil(nativeWanted * plan.value.nativeStepMs * WINDOW_ALLOWANCE)
    const bars = await this._fetchNative(
      plan.value.symbol,
      plan.value.schema,
      endMs - windowMs,
      endMs,
    )
    if (!bars.ok) {
      return bars
    }
    const closed = bars.value.filter((bar) => bar.timeMs + plan.value.nativeStepMs <= endMs)
    const candles = databentoCandlesForTimeframe(closed, symbolId, timeframe, plan.value.native)
    const stepMs = timeframeMs(timeframe) ?? plan.value.nativeStepMs
    return ok(candles.filter((candle) => candle.timeMs + stepMs <= endMs).slice(-limit))
  }

  private _plan(
    symbolId: string,
    timeframe: string,
  ): Result<
    {
      readonly symbol: string
      readonly schema: string
      readonly native: string
      readonly nativeStepMs: number
      readonly ratio: number
    },
    Error
  > {
    const symbol = databentoContinuousSymbol(symbolId)
    if (symbol === undefined) {
      return err(
        new Error(
          `databento serves no instrument ${symbolId} (serves ${DATABENTO_INSTRUMENTS.map(
            (instrument) => instrument.symbolId,
          ).join(', ')})`,
        ),
      )
    }
    const native = nativeDatabentoTimeframe(timeframe)
    if (native === undefined) {
      return err(
        new Error(
          `databento serves no ${timeframe} candles (serves ${DATABENTO_SERVED_TIMEFRAMES.join(', ')})`,
        ),
      )
    }
    const nativeStepMs = timeframeMs(native)
    const stepMs = timeframeMs(timeframe)
    if (nativeStepMs === undefined || stepMs === undefined) {
      return err(new Error(`unknown timeframe ${timeframe}`))
    }
    return ok({
      symbol,
      schema: databentoSchemaFor(native),
      native,
      nativeStepMs,
      ratio: Math.round(stepMs / nativeStepMs),
    })
  }

  private async _fetchNative(
    symbol: string,
    schema: string,
    startMs: number,
    endMs: number,
  ): Promise<Result<readonly DatabentoOhlcvBar[], Error>> {
    const apiKey = await this._config.apiKeyProvider()
    if (apiKey === undefined || apiKey.length === 0) {
      return err(
        new Error(
          'Databento is not connected: add your own Databento API key in Settings to load CME futures data.',
        ),
      )
    }
    const fetched = await withRetries(
      () =>
        this._config.client.fetchOhlcv(apiKey, {
          symbol,
          schema,
          startMs: Math.floor(startMs),
          endMs: Math.floor(endMs),
        }),
      {
        timeoutMs: CALL_TIMEOUT_MS,
        maxAttempts: MAX_ATTEMPTS,
        retryDelayMs: RETRY_DELAY_MS,
        timeoutLabel: 'databento',
        errorLabel: 'databento',
      },
    )
    if (!fetched.ok) {
      return fetched
    }
    // Upstream order is by bar start, but the adapter does not lean on
    // it: sort and drop duplicate starts so resampling and slicing see
    // the strictly increasing series the chart requires.
    const sorted = [...fetched.value].sort((a, b) => a.timeMs - b.timeMs)
    const bars: DatabentoOhlcvBar[] = []
    for (const bar of sorted) {
      const last = bars[bars.length - 1]
      if (last === undefined || bar.timeMs > last.timeMs) {
        bars.push(bar)
      }
    }
    return ok(bars)
  }
}
