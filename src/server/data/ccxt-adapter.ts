// One REST exchange instance lives for the adapter's lifetime: CCXT
// caches the loaded market list on the instance, and those lists are
// the heavy payload the search path depends on, so recreating the
// instance per call would refetch them every time.
import ccxt, { type Exchange, type MarketInterface } from "ccxt"
import { err, from, ok, type Result } from "super-result"

import type { FundingRatePoint, SymbolHit } from "../../shared/api-types.js"
import {
  CRYPTO_TIMEFRAMES,
  timeframeMs,
  type Candle,
  type CandleSource,
} from "../../shared/candle.js"
import { withRetries } from "./async-helpers.js"
import type { MarketDataAdapter } from "./market-data-adapter.js"
import { rankSymbolHits } from "./symbol-matching.js"

// Exchange classes are looked up by id on the CCXT module at runtime:
// the library's own export table is the single source of truth for
// which exchanges exist, so a new CCXT release widens the served set
// without a code change here. The narrowing is a typeof check because
// the module also exports non-class values (version strings, error
// classes are functions too but are never named by an exchange id
// from ccxt.exchanges, which is the only id source callers use).
type ExchangeConstructor = new (options?: Record<string, unknown>) => Exchange

function lookupConstructor(
  moduleTable: Record<string, unknown>,
  exchangeId: string,
): ExchangeConstructor | undefined {
  const candidate: unknown = moduleTable[exchangeId]
  return typeof candidate === "function" ? (candidate as ExchangeConstructor) : undefined
}

export function ccxtRestConstructor(exchangeId: string): ExchangeConstructor | undefined {
  return lookupConstructor(ccxt as unknown as Record<string, unknown>, exchangeId)
}

/**
 * The exchange's own declared timeframe table is the honest
 * availability answer for the ladder's less common steps (an
 * exchange may serve 1h but not 3h or 1M): when CCXT publishes a
 * table and the timeframe is not in it, the adapter refuses with a
 * named error -- which the pane surfaces -- instead of letting the
 * exchange fail obscurely mid-walk. An exchange without a declared
 * table is asked directly and its error surfaces the same way.
 */
export function undeclaredTimeframeError(
  exchange: Exchange,
  exchangeId: string,
  timeframe: string,
): Error | undefined {
  const declared: unknown = (exchange as { timeframes?: unknown }).timeframes
  if (declared === null || typeof declared !== "object") {
    return undefined
  }
  const keys = Object.keys(declared as Record<string, unknown>)
  if (keys.length === 0 || keys.includes(timeframe)) {
    return undefined
  }
  return new Error(
    `${exchangeId} does not serve timeframe ${timeframe} (serves ${keys.join(", ")})`,
  )
}

export function ccxtProConstructor(exchangeId: string): ExchangeConstructor | undefined {
  return lookupConstructor(ccxt.pro as unknown as Record<string, unknown>, exchangeId)
}

export interface CcxtAdapterConfig {
  // Any CCXT exchange id; the registry enumerates them from the
  // library, so this is deliberately not a closed union.
  readonly exchangeId: string
  readonly httpsProxy: string | undefined
  // A spot-only public-data host (Binance's, when the main host refuses
  // the location) serves no perpetual markets; configuring one therefore
  // also confines the loaded market list to spot.
  readonly spotApiUrl: string | undefined
}

const CALL_TIMEOUT_MS = 30_000
const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 500
const PAGE_LIMIT = 1_000
const MAX_PAGES = 24
const FUNDING_PAGE_LIMIT = 100
const FUNDING_MAX_PAGES = 60
const DEFAULT_CANDLE_LIMIT = 500

type OhlcvRow = readonly (number | undefined)[]

function toCandle(
  row: OhlcvRow,
  symbolId: string,
  timeframe: string,
  source: CandleSource,
): Candle {
  return {
    timeMs: row[0] ?? 0,
    open: row[1] ?? 0,
    high: row[2] ?? 0,
    low: row[3] ?? 0,
    close: row[4] ?? 0,
    volume: row[5] ?? 0,
    symbolId,
    timeframe,
    source,
  }
}

export function ccxtRowToCandle(
  row: OhlcvRow,
  symbolId: string,
  timeframe: string,
  source: CandleSource,
): Candle {
  return toCandle(row, symbolId, timeframe, source)
}

// The app denominates in USD and USDT only: other quote currencies
// would flood search with near-duplicate pairs for every base asset.
const SERVED_QUOTES: readonly string[] = ["USDT", "USD"]

export function ccxtSymbolHits(
  markets: Readonly<Record<string, MarketInterface>>,
  source: CandleSource,
): SymbolHit[] {
  const hits: SymbolHit[] = []
  for (const market of Object.values(markets)) {
    if (market.active === false || typeof market.symbol !== "string") {
      continue
    }
    if (!SERVED_QUOTES.includes(market.quote ?? "")) {
      continue
    }
    if (market.type === "spot") {
      hits.push({
        symbolId: market.symbol,
        source,
        label: `${market.base ?? ""} / ${market.quote ?? ""} · Spot`,
      })
    } else if (market.type === "swap" && market.linear === true && market.settle === market.quote) {
      hits.push({
        symbolId: market.symbol,
        source,
        label: `${market.base ?? ""} / ${market.quote ?? ""} · Perpetual`,
      })
    }
  }
  return hits.sort((a, b) => a.symbolId.localeCompare(b.symbolId))
}

async function withCcxtRetries<T>(exchangeId: string, operation: () => Promise<T>): Promise<T> {
  return withRetries(operation, {
    timeoutMs: CALL_TIMEOUT_MS,
    maxAttempts: MAX_ATTEMPTS,
    retryDelayMs: RETRY_DELAY_MS,
    timeoutLabel: "ccxt",
    errorLabel: exchangeId,
  })
}

export interface CcxtCatalogue {
  // The exchange's own display name as CCXT reports it ("KuCoin"),
  // carried onto the hits so the client can name a long-tail source.
  readonly exchangeName: string
  readonly hits: readonly SymbolHit[]
}

// Loads one exchange's market list on a throwaway instance and keeps
// only the slim search hits. The full market objects are the heavy
// payload (tens of MB of heap for a large exchange); the hits are a
// few hundred KB at most, and a search catalogue spanning a hundred
// exchanges only fits in that smaller shape. Candle serving builds
// its own long-lived adapter — and its own market list — on demand.
export async function loadCcxtCatalogue(
  exchangeId: string,
  httpsProxy: string | undefined,
): Promise<Result<CcxtCatalogue, Error>> {
  const constructor = ccxtRestConstructor(exchangeId)
  if (constructor === undefined) {
    return err(new Error(`ccxt has no exchange named ${exchangeId}`))
  }
  const options: { enableRateLimit: boolean; timeout: number; httpsProxy?: string } = {
    enableRateLimit: true,
    timeout: CALL_TIMEOUT_MS,
  }
  if (httpsProxy !== undefined) {
    options.httpsProxy = httpsProxy
  }
  const exchange = new constructor(options)
  const proxyLoaded = await from(() => exchange.loadProxyModules())
  if (!proxyLoaded.ok) {
    return proxyLoaded
  }
  const loaded = await from(() => withCcxtRetries(exchangeId, () => exchange.loadMarkets()))
  if (!loaded.ok) {
    return loaded
  }
  const markets = exchange.markets
  if (!markets) {
    return err(new Error(`${exchangeId} market list was empty after loadMarkets`))
  }
  const hits = ccxtSymbolHits(markets, exchangeId)
  if (hits.length === 0) {
    return err(new Error(`${exchangeId} market list contained no servable USDT/USD markets`))
  }
  return ok({ exchangeName: exchange.name ?? exchangeId, hits })
}

export class CcxtAdapter implements MarketDataAdapter {
  readonly source: CandleSource

  private readonly _config: CcxtAdapterConfig
  private _exchange: Promise<Result<Exchange, Error>> | undefined
  private _markets: Promise<Result<Readonly<Record<string, MarketInterface>>, Error>> | undefined

  constructor(config: CcxtAdapterConfig) {
    this._config = config
    this.source = config.exchangeId
  }

  async searchSymbols(query: string, limit: number): Promise<Result<readonly SymbolHit[], Error>> {
    const markets = await this._loadMarkets()
    if (!markets.ok) {
      return markets
    }
    return ok(rankSymbolHits(ccxtSymbolHits(markets.value, this.source), query).slice(0, limit))
  }

  async fetchCandles(
    symbolId: string,
    timeframe: string,
    limit?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    if (!CRYPTO_TIMEFRAMES.includes(timeframe)) {
      return err(
        new Error(`${this._config.exchangeId} adapter does not serve timeframe ${timeframe}`),
      )
    }
    const step = timeframeMs(timeframe)
    if (step === undefined) {
      return err(new Error(`unknown timeframe ${timeframe}`))
    }
    const market = await this._marketFor(symbolId)
    if (!market.ok) {
      return market
    }
    if (market.value.type !== "spot" && market.value.type !== "swap") {
      return err(
        new Error(
          `${this._config.exchangeId} serves no candles for market type ${market.value.type ?? "unknown"}`,
        ),
      )
    }
    const exchange = await this._restExchange()
    if (!exchange.ok) {
      return exchange
    }
    const undeclared = undeclaredTimeframeError(exchange.value, this._config.exchangeId, timeframe)
    if (undeclared !== undefined) {
      return err(undeclared)
    }
    const wanted = Math.max(1, limit ?? DEFAULT_CANDLE_LIMIT)
    const now = Date.now()
    let cursor = Math.floor((now - wanted * step) / step) * step
    const candles: Candle[] = []
    // Pages walk forward from the window start because exchanges cap
    // bars per call at different depths; a page that fails to advance
    // the cursor (an exchange ignoring `since`) ends the walk instead
    // of looping on the same page.
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const fetched = await from(() =>
        this._withRetries(() => exchange.value.fetchOHLCV(symbolId, timeframe, cursor, PAGE_LIMIT)),
      )
      if (!fetched.ok) {
        return fetched
      }
      let advanced = false
      for (const row of fetched.value) {
        const last = candles[candles.length - 1]
        if (row[0] === undefined || (last !== undefined && row[0] <= last.timeMs)) {
          continue
        }
        candles.push(toCandle(row, symbolId, timeframe, this.source))
        advanced = true
      }
      const newest = candles[candles.length - 1]
      if (!advanced || newest === undefined || newest.timeMs >= now || candles.length >= wanted) {
        break
      }
      cursor = newest.timeMs + step
    }
    return ok(candles.slice(-wanted))
  }

  async fetchCandlesBefore(
    symbolId: string,
    timeframe: string,
    endMs: number,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>> {
    if (!CRYPTO_TIMEFRAMES.includes(timeframe)) {
      return err(
        new Error(`${this._config.exchangeId} adapter does not serve timeframe ${timeframe}`),
      )
    }
    const step = timeframeMs(timeframe)
    if (step === undefined) {
      return err(new Error(`unknown timeframe ${timeframe}`))
    }
    const market = await this._marketFor(symbolId)
    if (!market.ok) {
      return market
    }
    if (market.value.type !== "spot" && market.value.type !== "swap") {
      return err(
        new Error(
          `${this._config.exchangeId} serves no candles for market type ${market.value.type ?? "unknown"}`,
        ),
      )
    }
    const exchange = await this._restExchange()
    if (!exchange.ok) {
      return exchange
    }
    const undeclared = undeclaredTimeframeError(exchange.value, this._config.exchangeId, timeframe)
    if (undeclared !== undefined) {
      return err(undeclared)
    }
    const wanted = Math.max(1, limit)
    // The same forward walk as fetchCandles, but the window ends at
    // endMs instead of now: the cursor starts one page before the end
    // point and the walk stops at the window's edge.
    let cursor = Math.floor((endMs - wanted * step) / step) * step
    const candles: Candle[] = []
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const fetched = await from(() =>
        this._withRetries(() => exchange.value.fetchOHLCV(symbolId, timeframe, cursor, PAGE_LIMIT)),
      )
      if (!fetched.ok) {
        return fetched
      }
      let advanced = false
      for (const row of fetched.value) {
        const last = candles[candles.length - 1]
        if (row[0] === undefined || (last !== undefined && row[0] <= last.timeMs)) {
          continue
        }
        if (row[0] + step > endMs) {
          continue
        }
        candles.push(toCandle(row, symbolId, timeframe, this.source))
        advanced = true
      }
      const newest = candles[candles.length - 1]
      if (
        !advanced ||
        newest === undefined ||
        newest.timeMs + step >= endMs ||
        candles.length >= wanted
      ) {
        break
      }
      cursor = newest.timeMs + step
    }
    return ok(candles.slice(-wanted))
  }

  async fetchFundingHistory(
    symbolId: string,
    sinceMs: number,
    untilMs: number,
  ): Promise<Result<readonly FundingRatePoint[], Error>> {
    const market = await this._marketFor(symbolId)
    if (!market.ok) {
      return market
    }
    if (market.value.type !== "swap") {
      return err(
        new Error(
          `funding history is not supplied by ${this._config.exchangeId} for ${symbolId}: not a perpetual market`,
        ),
      )
    }
    const exchange = await this._restExchange()
    if (!exchange.ok) {
      return exchange
    }
    if (exchange.value.has?.fetchFundingRateHistory !== true) {
      return err(new Error(`funding history is not supplied by ${this._config.exchangeId}`))
    }
    const points: FundingRatePoint[] = []
    let cursor = sinceMs
    for (let page = 0; page < FUNDING_MAX_PAGES; page += 1) {
      const fetched = await from(() =>
        this._withRetries(() =>
          exchange.value.fetchFundingRateHistory(symbolId, cursor, FUNDING_PAGE_LIMIT),
        ),
      )
      if (!fetched.ok) {
        return fetched
      }
      const rows: FundingRatePoint[] = []
      for (const row of fetched.value) {
        const { timestamp, fundingRate } = row
        if (typeof timestamp !== "number" || typeof fundingRate !== "number") {
          continue
        }
        if (timestamp < sinceMs || timestamp > untilMs) {
          continue
        }
        rows.push({ timeMs: timestamp, rate: fundingRate })
      }
      rows.sort((a, b) => a.timeMs - b.timeMs)
      if (rows.length === 0) {
        break
      }
      for (const row of rows) {
        const last = points[points.length - 1]
        if (last === undefined || row.timeMs > last.timeMs) {
          points.push(row)
        }
      }
      const newest = rows[rows.length - 1] as FundingRatePoint
      if (newest.timeMs >= untilMs || rows.length < FUNDING_PAGE_LIMIT) {
        break
      }
      cursor = newest.timeMs + 1
    }
    return ok(points)
  }

  async createProExchange(): Promise<Result<Exchange, Error>> {
    const constructor = ccxtProConstructor(this._config.exchangeId)
    if (constructor === undefined) {
      return err(new Error(`ccxt.pro has no streaming exchange for ${this._config.exchangeId}`))
    }
    const options: {
      enableRateLimit: boolean
      httpsProxy?: string
      wssProxy?: string
      urls?: { api: { public: string } }
      options?: { fetchMarkets: { types: string[] } }
    } = { enableRateLimit: true }
    if (this._config.httpsProxy !== undefined) {
      options.httpsProxy = this._config.httpsProxy
      options.wssProxy = this._config.httpsProxy
    }
    // The streaming instance loads the same market list before its
    // first watch, so a spot-confined REST configuration must confine
    // it too, or the watch dies on the unreachable futures list.
    if (this._config.spotApiUrl !== undefined) {
      options.urls = { api: { public: this._config.spotApiUrl } }
      options.options = { fetchMarkets: { types: ["spot"] } }
    }
    const exchange = new constructor(options)
    const loaded = await from(() => exchange.loadProxyModules())
    if (!loaded.ok) {
      return loaded
    }
    return ok(exchange)
  }

  supportsWatch(exchange: Exchange): boolean {
    return exchange.has?.watchOHLCV === true
  }

  private async _marketFor(symbolId: string): Promise<Result<MarketInterface, Error>> {
    const markets = await this._loadMarkets()
    if (!markets.ok) {
      return markets
    }
    const market = markets.value[symbolId]
    if (market === undefined) {
      return err(new Error(`${this._config.exchangeId} does not serve symbol ${symbolId}`))
    }
    return ok(market)
  }

  private _loadMarkets(): Promise<Result<Readonly<Record<string, MarketInterface>>, Error>> {
    if (this._markets === undefined) {
      this._markets = (async (): Promise<
        Result<Readonly<Record<string, MarketInterface>>, Error>
      > => {
        const attempted = await from(() => this._fetchMarkets())
        const result = attempted.ok ? attempted.value : attempted
        if (!result.ok) {
          // A failed load is not cached: the next call retries the exchange.
          this._markets = undefined
        }
        return result
      })()
    }
    return this._markets
  }

  private async _fetchMarkets(): Promise<Result<Readonly<Record<string, MarketInterface>>, Error>> {
    const exchange = await this._restExchange()
    if (!exchange.ok) {
      return exchange
    }
    const loaded = await from(() => this._withRetries(() => exchange.value.loadMarkets()))
    if (!loaded.ok) {
      return loaded
    }
    const markets = exchange.value.markets
    if (!markets) {
      return err(new Error(`${this._config.exchangeId} market list was empty after loadMarkets`))
    }
    return ok(markets)
  }

  private _restExchange(): Promise<Result<Exchange, Error>> {
    if (this._exchange === undefined) {
      this._exchange = (async (): Promise<Result<Exchange, Error>> => {
        const attempted = await from(() => this._createRestExchange())
        const result = attempted.ok ? attempted.value : attempted
        if (!result.ok) {
          this._exchange = undefined
        }
        return result
      })()
    }
    return this._exchange
  }

  private async _createRestExchange(): Promise<Result<Exchange, Error>> {
    const constructor = ccxtRestConstructor(this._config.exchangeId)
    if (constructor === undefined) {
      return err(new Error(`ccxt has no exchange named ${this._config.exchangeId}`))
    }
    // Proxy keys are only set when a proxy exists: CCXT's constructor
    // rejects explicit undefined under exactOptionalPropertyTypes.
    const options: {
      enableRateLimit: boolean
      timeout: number
      httpsProxy?: string
      urls?: { api: { public: string } }
      options?: { fetchMarkets: { types: string[] } }
    } = { enableRateLimit: true, timeout: CALL_TIMEOUT_MS }
    if (this._config.httpsProxy !== undefined) {
      options.httpsProxy = this._config.httpsProxy
    }
    if (this._config.spotApiUrl !== undefined) {
      options.urls = { api: { public: this._config.spotApiUrl } }
      options.options = { fetchMarkets: { types: ["spot"] } }
    }
    const exchange = new constructor(options)
    const loaded = await from(() => exchange.loadProxyModules())
    if (!loaded.ok) {
      return loaded
    }
    return ok(exchange)
  }

  private async _withRetries<T>(operation: () => Promise<T>): Promise<T> {
    return withCcxtRetries(this._config.exchangeId, operation)
  }
}
