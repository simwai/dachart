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
}

const YahooFinanceConstructor = YahooFinance as unknown as new () => YahooFinanceClient
const yahooClient = new YahooFinanceConstructor()

import type { SymbolHit } from "../../shared/api-types.js"
import { SYMBOL_ID_PATTERN, type Candle, type CandleSource } from "../../shared/candle.js"
import type { MarketDataAdapter } from "./market-data-adapter.js"

const CALL_TIMEOUT_MS = 30_000
const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 500
const HISTORY_WINDOW_MS = 90 * 24 * 60 * 60 * 1000

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`yahoo call timed out after ${timeoutMs}ms`))
    }, timeoutMs)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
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

function parseChartResult(raw: unknown, symbolId: string): Candle[] {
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
      timeframe: "1d",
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

export class YahooAdapter implements MarketDataAdapter {
  readonly source: CandleSource = "yahoo"

  async fetchCandles(
    symbolId: string,
    timeframe: string,
    limit?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    if (timeframe !== "1d") {
      return err(new Error(`yahoo adapter serves daily candles only, not timeframe ${timeframe}`))
    }
    const period2 = new Date()
    const period1 = new Date(period2.getTime() - HISTORY_WINDOW_MS)
    const attempted = await from(() =>
      this._withRetries(async () =>
        parseChartResult(
          await yahooClient.chart(symbolId, {
            period1,
            period2,
            interval: "1d",
            return: "array",
          }),
          symbolId,
        ),
      ),
    )
    if (!attempted.ok) {
      return attempted
    }
    if (limit === undefined) {
      return ok(attempted.value)
    }
    return ok(attempted.value.slice(Math.max(0, attempted.value.length - limit)))
  }

  async searchSymbols(query: string, limit: number): Promise<Result<readonly SymbolHit[], Error>> {
    const attempted = await from(() =>
      this._withRetries(async () =>
        parseSearchResult(await yahooClient.search(query, { quotesCount: limit, newsCount: 0 })),
      ),
    )
    return attempted.ok ? ok(attempted.value) : attempted
  }

  private async _withRetries<T>(operation: () => Promise<T>): Promise<T> {
    let lastError: Error = new Error("yahoo call did not run")
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        return await withTimeout(operation(), CALL_TIMEOUT_MS)
      } catch (error) {
        lastError = error instanceof Error ? error : new Error("yahoo call failed")
        if (attempt < MAX_ATTEMPTS) {
          await delay(RETRY_DELAY_MS * attempt)
        }
      }
    }
    throw lastError
  }
}
