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
import { err, ok, type Result } from "super-result"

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
import { SYMBOL_ID_PATTERN, type Candle } from "../../shared/candle.js"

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function parseChartResult(raw: unknown, symbolId: string): Candle[] {
  if (!isRecord(raw) || !Array.isArray(raw["quotes"])) {
    throw new Error("yahoo chart payload has no quotes array")
  }
  const candles: Candle[] = []
  for (const entry of raw["quotes"]) {
    if (!isRecord(entry)) {
      continue
    }
    const open = numberOrNull(entry["open"])
    const high = numberOrNull(entry["high"])
    const low = numberOrNull(entry["low"])
    const close = numberOrNull(entry["close"])
    const date = entry["date"]
    if (open === null || high === null || low === null || close === null) {
      continue
    }
    if (!(date instanceof Date)) {
      continue
    }
    candles.push({
      timeMs: date.getTime(),
      open,
      high,
      low,
      close,
      volume: numberOrNull(entry["volume"]) ?? 0,
      symbolId,
      timeframe: "1d",
      source: "yahoo",
    })
  }
  return candles
}

function parseSearchResult(raw: unknown): SymbolHit[] {
  if (!isRecord(raw) || !Array.isArray(raw["quotes"])) {
    throw new Error("yahoo search payload has no quotes array")
  }
  const hits: SymbolHit[] = []
  for (const entry of raw["quotes"]) {
    if (!isRecord(entry)) {
      continue
    }
    const symbol = entry["symbol"]
    const quoteType = entry["quoteType"]
    if (typeof symbol !== "string" || !SYMBOL_ID_PATTERN.test(symbol)) {
      continue
    }
    if (quoteType !== "EQUITY" && quoteType !== "ETF") {
      continue
    }
    const longName = entry["longname"]
    const shortName = entry["shortname"]
    const label =
      typeof longName === "string" && longName.length > 0
        ? longName
        : typeof shortName === "string" && shortName.length > 0
          ? shortName
          : symbol
    hits.push({ symbolId: symbol, source: "yahoo", label })
  }
  return hits
}

export class YahooAdapter {
  async fetchDailyHistory(symbolId: string): Promise<Result<readonly Candle[], Error>> {
    const period2 = new Date()
    const period1 = new Date(period2.getTime() - HISTORY_WINDOW_MS)
    try {
      const candles = await this._withRetries(async () =>
        parseChartResult(
          await yahooClient.chart(symbolId, {
            period1,
            period2,
            interval: "1d",
            return: "array",
          }),
          symbolId,
        ),
      )
      return ok(candles)
    } catch (error) {
      return err(error instanceof Error ? error : new Error("yahoo call failed"))
    }
  }

  async searchSymbols(query: string): Promise<Result<readonly SymbolHit[], Error>> {
    try {
      const hits = await this._withRetries(async () =>
        parseSearchResult(await yahooClient.search(query, { quotesCount: 10, newsCount: 0 })),
      )
      return ok(hits)
    } catch (error) {
      return err(error instanceof Error ? error : new Error("yahoo search failed"))
    }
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
