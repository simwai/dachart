// The library performs Yahoo's EU consent/crumb handshake itself, so no
// key and no manual cookies are needed here.
//
// A Yahoo call can stall for minutes because the library does not bound a
// hung request, while a retry succeeds in under a second; every call
// therefore runs under an explicit timeout with retries.
//
// The v4 class typing collapses chart() to an untyped result, so payloads
// are treated as unknown and narrowed by a runtime shape check before a
// single value is trusted.
import YahooFinance from "yahoo-finance2"
import { err, from, ok, type Result } from "super-result"
import { z } from "zod"

// v4's published types declare the default export as the instance type, but
// at runtime it is the class and the library requires instantiation (its own
// runtime error says: "Call const yahooFinance = new YahooFinance() first").
// This cast states exactly that fact and nothing more.
interface YahooFinanceClient {
  chart(
    symbol: string,
    options: { period1: Date; period2: Date; interval: string; return: string },
  ): Promise<unknown>
  search(query: string, options: { quotesCount: number; newsCount: number }): Promise<unknown>
  quote(symbol: string): Promise<unknown>
}

const YahooFinanceConstructor = YahooFinance as unknown as new () => YahooFinanceClient
const yahooClient = new YahooFinanceConstructor()

import type { StockFundamentalsData, SymbolHit } from "../../shared/api-types.js"
import {
  resampleCandles,
  STOCK_TIMEFRAMES,
  SYMBOL_ID_PATTERN,
  timeframeMs,
  type Candle,
  type CandleSource,
} from "../../shared/candle.js"
import { withRetries } from "./async-helpers.js"
import type { MarketDataAdapter } from "./market-data-adapter.js"

const CALL_TIMEOUT_MS = 30_000
const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 500
const DAY_MS = 24 * 60 * 60 * 1000
// Yahoo refuses a window wider than the interval's retention, so each
// timeframe's window stops a step short of the stated limit: 1m bars
// reach back ~7 days, 15m ~60 days, hourly ~730 days, and daily bars
// the full five years the stock charts have always shown (~1,260
// rows, cheap because daily bars are few).
const TIMEFRAME_WINDOWS: Readonly<Record<string, { interval: string; windowMs: number }>> = {
  "1m": { interval: "1m", windowMs: 7 * DAY_MS - 3_600_000 },
  "5m": { interval: "5m", windowMs: 60 * DAY_MS - 3_600_000 },
  "15m": { interval: "15m", windowMs: 60 * DAY_MS - 3_600_000 },
  "30m": { interval: "30m", windowMs: 60 * DAY_MS - 3_600_000 },
  "1h": { interval: "60m", windowMs: 730 * DAY_MS - 3_600_000 },
  "1d": { interval: "1d", windowMs: 5 * 365 * DAY_MS },
  "1w": { interval: "1wk", windowMs: 5 * 365 * DAY_MS },
  "1M": { interval: "1mo", windowMs: 5 * 365 * DAY_MS },
}

// Ladder steps Yahoo has no native interval for, built by
// aggregating the next-lower native interval (3m from 1m; the
// multi-hour steps from 1h). The aggregated series inherits the
// source interval's retention window: a 4h stock series reaches
// exactly as far back as the 1h series it is built from.
const AGGREGATED_FROM: Readonly<Record<string, string>> = {
  "3m": "1m",
  "2h": "1h",
  "3h": "1h",
  "4h": "1h",
  "6h": "1h",
  "12h": "1h",
}

const chartPayloadSchema = z.object({ quotes: z.array(z.unknown()) })

const chartEntrySchema = z.object({
  open: z.number(),
  high: z.number(),
  low: z.number(),
  close: z.number(),
  // A missing or unusable volume reads as 0, never as a skipped candle.
  volume: z.number().catch(0),
  date: z.date(),
})

function parseChartResult(raw: unknown, symbolId: string, timeframe: string): Candle[] {
  const payload = chartPayloadSchema.safeParse(raw)
  if (!payload.success) {
    throw new Error("yahoo chart payload has no quotes array")
  }
  const candles: Candle[] = []
  for (const entry of payload.data.quotes) {
    const parsed = chartEntrySchema.safeParse(entry)
    if (!parsed.success) {
      continue
    }
    candles.push({
      timeMs: parsed.data.date.getTime(),
      open: parsed.data.open,
      high: parsed.data.high,
      low: parsed.data.low,
      close: parsed.data.close,
      volume: parsed.data.volume,
      symbolId,
      timeframe,
      source: "yahoo",
    })
  }
  return candles
}

const searchPayloadSchema = z.object({ quotes: z.array(z.unknown()) })

const searchEntrySchema = z.object({
  symbol: z.string().regex(SYMBOL_ID_PATTERN),
  quoteType: z.enum(["EQUITY", "ETF"]),
  // The label falls back longname -> shortname -> symbol; an unusable
  // name is an empty string here, never a skipped hit.
  longname: z.string().min(1).catch(""),
  shortname: z.string().min(1).catch(""),
})

function parseSearchResult(raw: unknown): SymbolHit[] {
  const payload = searchPayloadSchema.safeParse(raw)
  if (!payload.success) {
    throw new Error("yahoo search payload has no quotes array")
  }
  const hits: SymbolHit[] = []
  for (const entry of payload.data.quotes) {
    const parsed = searchEntrySchema.safeParse(entry)
    if (!parsed.success) {
      continue
    }
    const hit = parsed.data
    hits.push({
      symbolId: hit.symbol,
      source: "yahoo",
      label: hit.longname || hit.shortname || hit.symbol,
    })
  }
  return hits
}

// One quote call carries every fundamentals field the block shows,
// so quoteSummary's heavier module machinery is not needed. A field
// that is absent or unusable reads as undefined here and as null in
// the result: the block shows a dash for it, never a guess.
const optionalQuoteNumber = z.number().optional().catch(undefined)
const optionalQuoteDate = z.date().optional().catch(undefined)

const quotePayloadSchema = z.object({
  currency: z.string().min(1).optional().catch(undefined),
  regularMarketPrice: optionalQuoteNumber,
  marketCap: optionalQuoteNumber,
  trailingPE: optionalQuoteNumber,
  epsTrailingTwelveMonths: optionalQuoteNumber,
  dividendYield: optionalQuoteNumber,
  trailingAnnualDividendYield: optionalQuoteNumber,
  fiftyTwoWeekHigh: optionalQuoteNumber,
  fiftyTwoWeekLow: optionalQuoteNumber,
  earningsTimestamp: optionalQuoteDate,
  earningsTimestampStart: optionalQuoteDate,
})

function finiteOrNull(value: number | undefined): number | null {
  return value !== undefined && Number.isFinite(value) ? value : null
}

function parseQuoteResult(raw: unknown): StockFundamentalsData {
  const payload = quotePayloadSchema.safeParse(raw)
  if (!payload.success) {
    throw new Error("yahoo quote payload does not match the expected shape")
  }
  const quote = payload.data
  // Yahoo names the upcoming earnings date either directly or as the
  // start of its estimate window. A date that has already passed is
  // a stale leftover, not a next date, so it reads as missing.
  const earnings = quote.earningsTimestampStart ?? quote.earningsTimestamp
  const earningsDate =
    earnings !== undefined && earnings.getTime() >= new Date().setUTCHours(0, 0, 0, 0)
      ? earnings.toISOString().slice(0, 10)
      : null
  return {
    currency: quote.currency ?? null,
    price: finiteOrNull(quote.regularMarketPrice),
    marketCap: finiteOrNull(quote.marketCap),
    trailingPe: finiteOrNull(quote.trailingPE),
    epsTtm: finiteOrNull(quote.epsTrailingTwelveMonths),
    // Yahoo reports its two yield fields in different units: the
    // plain yield is a percentage (0.31 means 0.31%), the trailing
    // annual yield a fraction (0.0031). Both are normalised to the
    // fraction the response contract promises; the plain field wins
    // where a symbol reports both.
    dividendYield: finiteOrNull(
      quote.dividendYield !== undefined
        ? quote.dividendYield / 100
        : quote.trailingAnnualDividendYield,
    ),
    fiftyTwoWeekHigh: finiteOrNull(quote.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: finiteOrNull(quote.fiftyTwoWeekLow),
    nextEarningsDate: earningsDate,
  }
}

export class YahooAdapter implements MarketDataAdapter {
  readonly source: CandleSource = "yahoo"

  async fetchCandles(
    symbolId: string,
    timeframe: string,
    limit?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const spec = this._specFor(timeframe)
    if (spec === undefined) {
      return err(
        new Error(
          `yahoo adapter does not serve timeframe ${timeframe} (serves ${STOCK_TIMEFRAMES.join(", ")})`,
        ),
      )
    }
    const period2 = new Date()
    const period1 = new Date(period2.getTime() - spec.windowMs)
    const attempted = await this._fetchTimeframe(symbolId, timeframe, period1, period2)
    if (!attempted.ok) {
      return attempted
    }
    if (limit === undefined) {
      return ok(attempted.value)
    }
    return ok(attempted.value.slice(Math.max(0, attempted.value.length - limit)))
  }

  // The page of bars ending at or before endMs: the window ending at
  // endMs is fetched whole (Yahoo has no paging cursor) and the page
  // is its newest `limit` bars whose bar end is at or before endMs.
  // Near a timeframe's retention edge the window holds fewer bars
  // than the page asked for, which the caller reads as exhaustion.
  async fetchCandlesBefore(
    symbolId: string,
    timeframe: string,
    endMs: number,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const spec = this._specFor(timeframe)
    const step = timeframeMs(timeframe)
    if (spec === undefined || step === undefined) {
      return err(
        new Error(
          `yahoo adapter does not serve timeframe ${timeframe} (serves ${STOCK_TIMEFRAMES.join(", ")})`,
        ),
      )
    }
    const period2 = new Date(endMs)
    const period1 = new Date(endMs - spec.windowMs)
    const attempted = await this._fetchTimeframe(symbolId, timeframe, period1, period2)
    if (!attempted.ok) {
      return attempted
    }
    const ended = attempted.value.filter((candle) => candle.timeMs + step <= endMs)
    return ok(ended.slice(Math.max(0, ended.length - limit)))
  }

  /** The window spec a timeframe fetches with: its own for a native
   * interval, its aggregation source's for an aggregated one. */
  private _specFor(timeframe: string): { interval: string; windowMs: number } | undefined {
    const source = AGGREGATED_FROM[timeframe] ?? timeframe
    return TIMEFRAME_WINDOWS[source]
  }

  /** Fetch a timeframe's bars over a window, aggregating from the
   * native source interval when the timeframe has none of its own. */
  private async _fetchTimeframe(
    symbolId: string,
    timeframe: string,
    period1: Date,
    period2: Date,
  ): Promise<Result<readonly Candle[], Error>> {
    const source = AGGREGATED_FROM[timeframe] ?? timeframe
    const spec = TIMEFRAME_WINDOWS[source]
    if (spec === undefined) {
      return err(new Error(`yahoo adapter does not serve timeframe ${timeframe}`))
    }
    const fetched = await this._fetchWindow(symbolId, source, spec.interval, period1, period2)
    if (!fetched.ok || source === timeframe) {
      return fetched
    }
    return ok(resampleCandles(fetched.value, timeframe))
  }

  async searchSymbols(query: string, limit: number): Promise<Result<readonly SymbolHit[], Error>> {
    const attempted = await from(() =>
      this._withRetries(async () =>
        parseSearchResult(await yahooClient.search(query, { quotesCount: limit, newsCount: 0 })),
      ),
    )
    return attempted.ok ? ok(attempted.value) : attempted
  }

  async fetchFundamentals(symbolId: string): Promise<Result<StockFundamentalsData, Error>> {
    const attempted = await from(() =>
      this._withRetries(async () => parseQuoteResult(await yahooClient.quote(symbolId))),
    )
    return attempted.ok ? ok(attempted.value) : attempted
  }

  private async _fetchWindow(
    symbolId: string,
    timeframe: string,
    interval: string,
    period1: Date,
    period2: Date,
  ): Promise<Result<readonly Candle[], Error>> {
    return from(() =>
      this._withRetries(async () =>
        parseChartResult(
          await yahooClient.chart(symbolId, {
            period1,
            period2,
            interval,
            return: "array",
          }),
          symbolId,
          timeframe,
        ),
      ),
    )
  }

  private async _withRetries<T>(operation: () => Promise<T>): Promise<T> {
    return withRetries(operation, {
      timeoutMs: CALL_TIMEOUT_MS,
      maxAttempts: MAX_ATTEMPTS,
      retryDelayMs: RETRY_DELAY_MS,
      timeoutLabel: "yahoo",
      errorLabel: "yahoo",
    })
  }
}
