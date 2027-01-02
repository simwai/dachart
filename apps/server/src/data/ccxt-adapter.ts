// One REST exchange instance lives for the adapter's lifetime: CCXT
// caches the loaded market list on the instance, and those lists are
// the heavy payload the search path depends on, so recreating the
// instance per call would refetch them every time.
import ccxt, { type Exchange, type MarketInterface, type Trade } from 'ccxt'

import { err, from, ok, type Result } from 'super-result'

import type { FundingRatePoint } from '@dachart/shared/api-types.js'
import { type SymbolHit } from '@dachart/shared/symbol-hit.interface.js'

import { CRYPTO_TIMEFRAMES, timeframeMs } from '@dachart/shared/candle-helpers.js'
import { type Candle } from '@dachart/shared/candle.interface.js'
import { type CandleSource } from '@dachart/shared/candle-schemas.js'

import { withRetries } from './async-helpers.js'

import type { MarketDataAdapter } from './market-data-adapter.interface.js'

import { rankSymbolHits } from './symbol-matching.js'

import { walkFundingPages } from './funding-walk.js'

import { type CcxtCatalogue } from './ccxt-catalogue.interface.js'

import { type CcxtAdapterConfig } from './ccxt-adapter-config.interface.js'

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
  return typeof candidate === 'function' ? (candidate as ExchangeConstructor) : undefined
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
  if (declared === null || typeof declared !== 'object') {
    return undefined
  }
  const keys = Object.keys(declared as Record<string, unknown>)
  if (keys.length === 0 || keys.includes(timeframe)) {
    return undefined
  }
  return new Error(
    `${exchangeId} does not serve timeframe ${timeframe} (serves ${keys.join(', ')})`,
  )
}

export function ccxtProConstructor(exchangeId: string): ExchangeConstructor | undefined {
  return lookupConstructor(ccxt.pro as unknown as Record<string, unknown>, exchangeId)
}

const CALL_TIMEOUT_MS = 30_000

const MAX_ATTEMPTS = 3

const RETRY_DELAY_MS = 500

const PAGE_LIMIT = 1_000

const MAX_PAGES = 24

const FUNDING_PAGE_LIMIT = 100

// Same budget as the Bybit walk: the shared walk errors rather
// than truncating when the budget runs out mid-range.
const FUNDING_MAX_PAGES = 200

// Kraken Futures answers a funding-history call with its whole
// retained series (hourly settlements, ~9,200 rows) and lets the
// caller slice it, so one wide call replaces ~90 narrow ones.
const KRAKEN_FUNDING_PAGE_LIMIT = 10_000

// Gate rejects a funding query whose start is more than 180 days
// back, so the walk starts at the floor instead of dying on the
// error; the settlements before the floor simply do not exist in
// the answer, and the tester's coverage rule reports the trades
// they touch as unavailable. One day of margin keeps the clamp
// clear of the venue's own boundary.
const GATE_FUNDING_WINDOW_MS = 179 * 86_400_000

// Bitget's funding endpoint paginates by page number only (100
// settlements a page, newest first) and retains 90 days; twelve
// pages always reach past the retention floor, so a walk that
// still has not covered the requested start by then is a genuine
// failure, not a budget to truncate at.
const BITGET_FUNDING_PAGE_SIZE = 100
const BITGET_FUNDING_MAX_PAGES = 12

const DEFAULT_CANDLE_LIMIT = 500

type OhlcvRow = readonly (number | undefined)[]

// One aggregated bar in progress for a trade-watched symbol: the
// running OHLCV of the bar containing the newest folded trade, the
// venue trade keys already folded into it (a reconnect replays the
// venue's recent trades, and a trade folded twice would double its
// volume), and the moment the REST seed snapshot was taken (trades
// timestamped at or before it are already inside the seed candle,
// so only their prices fold, never their volume).
interface TradeBarState {
  barStartMs: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  hasValues: boolean
  volumeCutoffMs: number
  readonly seenTradeKeys: Set<string>
}

// Bounds the dedupe set of an endless stream: past the cap the set
// restarts, and a replayed trade from before the restart can fold
// its volume a second time — a bounded, rare inaccuracy on the live
// edge, against unbounded memory on a stream that runs for weeks.
const MAX_SEEN_TRADE_KEYS = 8_192

function tradeBarRow(state: TradeBarState): OhlcvRow {
  return [state.barStartMs, state.open, state.high, state.low, state.close, state.volume]
}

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
const SERVED_QUOTES: readonly string[] = ['USDT', 'USD']

export function ccxtSymbolHits(
  markets: Readonly<Record<string, MarketInterface>>,
  source: CandleSource,
): SymbolHit[] {
  const hits: SymbolHit[] = []
  for (const market of Object.values(markets)) {
    if (market.active === false || typeof market.symbol !== 'string') {
      continue
    }
    if (!SERVED_QUOTES.includes(market.quote ?? '')) {
      continue
    }
    if (market.type === 'spot') {
      hits.push({
        symbolId: market.symbol,
        source,
        label: `${market.base ?? ''} / ${market.quote ?? ''} · Spot`,
      })
    } else if (market.type === 'swap' && market.linear === true && market.settle === market.quote) {
      hits.push({
        symbolId: market.symbol,
        source,
        label: `${market.base ?? ''} / ${market.quote ?? ''} · Perpetual`,
      })
    }
  }
  return hits.sort((a, b) => a.symbolId.localeCompare(b.symbolId))
}

async function withCcxtRetries<T>(
  exchangeId: string,
  operation: () => Promise<T>,
): Promise<Result<T, Error>> {
  return withRetries(() => from(operation), {
    timeoutMs: CALL_TIMEOUT_MS,
    maxAttempts: MAX_ATTEMPTS,
    retryDelayMs: RETRY_DELAY_MS,
    timeoutLabel: 'ccxt',
    errorLabel: exchangeId,
  })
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
  // The unconfined side of a spot-confined adapter (Binance): a
  // second exchange instance without the spot host override, whose
  // catalogue carries the perpetual markets the confined list
  // cannot see. Created lazily, only when a symbol misses the
  // primary catalogue.
  private _swapExchange: Promise<Result<Exchange, Error>> | undefined
  private _swapMarkets:
    Promise<Result<Readonly<Record<string, MarketInterface>>, Error>> | undefined
  // Aggregation state for trade-watched streams, keyed by
  // symbol|timeframe. It lives on the adapter, not on the streaming
  // exchange instance, because the stream layer recreates that
  // instance on every reconnect while the bar in progress must
  // survive it.
  private readonly _tradeBars = new Map<string, TradeBarState>()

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
    const route = await this._routeFor(symbolId)
    if (!route.ok) {
      return route
    }
    const market = route.value.market
    if (market.type !== 'spot' && market.type !== 'swap') {
      return err(
        new Error(
          `${this._config.exchangeId} serves no candles for market type ${market.type ?? 'unknown'}`,
        ),
      )
    }
    const exchange = route.value.exchange
    const undeclared = undeclaredTimeframeError(exchange, this._config.exchangeId, timeframe)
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
      const fetched = await this._withRetries(() =>
        exchange.fetchOHLCV(symbolId, timeframe, cursor, PAGE_LIMIT),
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
    const route = await this._routeFor(symbolId)
    if (!route.ok) {
      return route
    }
    const market = route.value.market
    if (market.type !== 'spot' && market.type !== 'swap') {
      return err(
        new Error(
          `${this._config.exchangeId} serves no candles for market type ${market.type ?? 'unknown'}`,
        ),
      )
    }
    const exchange = route.value.exchange
    const undeclared = undeclaredTimeframeError(exchange, this._config.exchangeId, timeframe)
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
      const fetched = await this._withRetries(() =>
        exchange.fetchOHLCV(symbolId, timeframe, cursor, PAGE_LIMIT),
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
    const route = await this._routeFor(symbolId)
    if (!route.ok) {
      return route
    }
    const market = route.value.market
    if (market.type !== 'swap') {
      return err(
        new Error(
          `funding history is not supplied by ${this._config.exchangeId} for ${symbolId}: not a perpetual market`,
        ),
      )
    }
    const rest = route.value.exchange
    if (rest.has?.fetchFundingRateHistory !== true) {
      return err(new Error(`funding history is not supplied by ${this._config.exchangeId}`))
    }
    if (this._config.exchangeId === 'bitget') {
      return this._fetchBitgetFundingHistory(rest, symbolId, sinceMs, untilMs)
    }
    // Gate dies on a start older than its 180-day window (see the
    // constant), so its walk begins at the floor.
    const walkSince =
      this._config.exchangeId === 'gate'
        ? Math.max(sinceMs, Date.now() - GATE_FUNDING_WINDOW_MS)
        : sinceMs
    const pageLimit =
      this._config.exchangeId === 'krakenfutures' ? KRAKEN_FUNDING_PAGE_LIMIT : FUNDING_PAGE_LIMIT
    return walkFundingPages(
      async (cursor) => {
        const fetched = await this._withRetries(() =>
          rest.fetchFundingRateHistory(symbolId, cursor, pageLimit),
        )
        if (!fetched.ok) {
          return fetched
        }
        const page: FundingRatePoint[] = []
        for (const row of fetched.value) {
          const { timestamp, fundingRate } = row
          if (typeof timestamp !== 'number' || typeof fundingRate !== 'number') {
            continue
          }
          page.push({ timeMs: timestamp, rate: fundingRate })
        }
        return ok(page)
      },
      walkSince,
      untilMs,
      pageLimit,
      FUNDING_MAX_PAGES,
    )
  }

  // Bitget's funding endpoint takes no time parameters at all: it
  // serves pages of 100 settlements, newest first, addressed by
  // page number, and retains 90 days. The walk therefore pages
  // backwards until the oldest settlement it has seen reaches the
  // requested start (or the venue runs dry), then keeps the range.
  // Running out of page budget before the start is covered errors,
  // like the shared walk: a partial series is never handed back.
  private async _fetchBitgetFundingHistory(
    rest: Exchange,
    symbolId: string,
    sinceMs: number,
    untilMs: number,
  ): Promise<Result<readonly FundingRatePoint[], Error>> {
    const points: FundingRatePoint[] = []
    let coveredStart = false
    for (let pageNo = 1; pageNo <= BITGET_FUNDING_MAX_PAGES; pageNo += 1) {
      const fetched = await this._withRetries(() =>
        rest.fetchFundingRateHistory(symbolId, undefined, BITGET_FUNDING_PAGE_SIZE, { pageNo }),
      )
      if (!fetched.ok) {
        return fetched
      }
      const rows: FundingRatePoint[] = []
      for (const row of fetched.value) {
        const { timestamp, fundingRate } = row
        if (typeof timestamp !== 'number' || typeof fundingRate !== 'number') {
          continue
        }
        rows.push({ timeMs: timestamp, rate: fundingRate })
      }
      if (rows.length === 0) {
        coveredStart = true
        break
      }
      rows.sort((a, b) => a.timeMs - b.timeMs)
      for (const row of rows) {
        if (row.timeMs >= sinceMs && row.timeMs <= untilMs) {
          points.push(row)
        }
      }
      const oldest = rows[0] as FundingRatePoint
      if (oldest.timeMs <= sinceMs || rows.length < BITGET_FUNDING_PAGE_SIZE) {
        coveredStart = true
        break
      }
    }
    if (!coveredStart) {
      return err(
        new Error(
          `bitget funding history for this range exceeds the ${BITGET_FUNDING_MAX_PAGES}-page walk budget; refusing a truncated series`,
        ),
      )
    }
    points.sort((a, b) => a.timeMs - b.timeMs)
    return ok(
      points.filter(
        (point, index) =>
          index === 0 || point.timeMs > (points[index - 1] as FundingRatePoint).timeMs,
      ),
    )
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
      options.options = { fetchMarkets: { types: ['spot'] } }
    }
    const exchange = new constructor(options)
    const loaded = await from(() => exchange.loadProxyModules())
    if (!loaded.ok) {
      return loaded
    }
    return ok(exchange)
  }

  supportsWatch(exchange: Exchange): boolean {
    return exchange.has?.watchOHLCV === true || exchange.has?.watchTrades === true
  }

  // The next candle rows for a streaming exchange: the venue's own
  // watchOHLCV where CCXT offers it, otherwise candles aggregated
  // from the venue's trade stream. Kraken Futures is the venue that
  // needs the second path — CCXT streams its trades, tickers and
  // order books but builds no candles (has.watchOHLCV is false), so
  // before this fallback its panes got the honest "not available"
  // while every other pinned venue streamed. The rows carry the
  // completed bar first when a trade opens a new one, then the
  // forming bar; the stream layer broadcasts the last row, exactly
  // as it does for a native watch.
  async watchCandleUpdates(
    exchange: Exchange,
    symbolId: string,
    timeframe: string,
  ): Promise<readonly OhlcvRow[]> {
    if (exchange.has?.watchOHLCV === true) {
      return exchange.watchOHLCV(symbolId, timeframe)
    }
    return this._watchAggregatedTrades(exchange, symbolId, timeframe)
  }

  private async _watchAggregatedTrades(
    exchange: Exchange,
    symbolId: string,
    timeframe: string,
  ): Promise<readonly OhlcvRow[]> {
    const step = timeframeMs(timeframe)
    if (step === undefined) {
      throw new Error(`unknown timeframe ${timeframe}`)
    }
    const key = `${symbolId}|${timeframe}`
    let state = this._tradeBars.get(key)
    if (state === undefined) {
      state = await this._seedTradeBar(exchange, symbolId, timeframe, step)
      this._tradeBars.set(key, state)
    }
    const trades = await exchange.watchTrades(symbolId)
    const rows: OhlcvRow[] = []
    for (const trade of trades) {
      const completed = this._foldTrade(state, trade, step)
      if (completed !== undefined) {
        rows.push(completed)
      }
    }
    if (state.hasValues) {
      rows.push(tradeBarRow(state))
    }
    return rows
  }

  // The forming bar a trade aggregation starts from: the venue's
  // own latest REST candle when it is the bar currently forming, so
  // the stream's first broadcast carries the bar's real open and
  // range instead of rebuilding them from the first trade seen. A
  // venue that cannot serve the timeframe over REST (Kraken Futures
  // declares no 3h) or an illiquid symbol whose last candle is an
  // older bar seeds an empty state instead: the first trade opens
  // the bar, and the completed bars stay the REST pages' business.
  private async _seedTradeBar(
    exchange: Exchange,
    symbolId: string,
    timeframe: string,
    step: number,
  ): Promise<TradeBarState> {
    const now = Date.now()
    const state: TradeBarState = {
      barStartMs: Math.floor(now / step) * step,
      open: 0,
      high: 0,
      low: 0,
      close: 0,
      volume: 0,
      hasValues: false,
      volumeCutoffMs: 0,
      seenTradeKeys: new Set<string>(),
    }
    const fetched = await from(() => exchange.fetchOHLCV(symbolId, timeframe, undefined, 2))
    if (!fetched.ok) {
      return state
    }
    const last = fetched.value[fetched.value.length - 1]
    if (last === undefined || last[0] !== state.barStartMs) {
      return state
    }
    state.open = last[1] ?? 0
    state.high = last[2] ?? 0
    state.low = last[3] ?? 0
    state.close = last[4] ?? 0
    state.volume = last[5] ?? 0
    state.hasValues = true
    // The snapshot was taken at the fetch start: trades timestamped
    // up to it are already inside the seed candle.
    state.volumeCutoffMs = now
    return state
  }

  // Folds one trade into the bar in progress and returns the
  // completed bar's row when the trade opens a new bar. A trade
  // from a bar the stream has already moved past (the venue's
  // subscribe backlog reaches back) is skipped: its bar is history
  // the REST pages own, never the live edge. When a trade jumps
  // several bars ahead, only the one bar in progress completes —
  // the empty bars in between are history too.
  private _foldTrade(state: TradeBarState, trade: Trade, step: number): OhlcvRow | undefined {
    const { timestamp, price, amount } = trade
    if (typeof timestamp !== 'number' || typeof price !== 'number') {
      return undefined
    }
    const tradeKey =
      typeof trade.id === 'string' && trade.id.length > 0
        ? trade.id
        : `${timestamp}|${price}|${amount ?? 0}|${trade.side ?? ''}`
    if (state.seenTradeKeys.has(tradeKey)) {
      return undefined
    }
    if (state.seenTradeKeys.size >= MAX_SEEN_TRADE_KEYS) {
      state.seenTradeKeys.clear()
    }
    state.seenTradeKeys.add(tradeKey)
    const barStartMs = Math.floor(timestamp / step) * step
    if (barStartMs < state.barStartMs) {
      return undefined
    }
    let completed: OhlcvRow | undefined
    if (barStartMs > state.barStartMs) {
      if (state.hasValues) {
        completed = tradeBarRow(state)
      }
      state.barStartMs = barStartMs
      state.hasValues = false
      state.volume = 0
    }
    const volume = typeof amount === 'number' ? amount : 0
    if (!state.hasValues) {
      state.open = price
      state.high = price
      state.low = price
      state.close = price
      state.volume = timestamp > state.volumeCutoffMs ? volume : 0
      state.hasValues = true
      return completed
    }
    state.high = Math.max(state.high, price)
    state.low = Math.min(state.low, price)
    state.close = price
    if (timestamp > state.volumeCutoffMs) {
      state.volume += volume
    }
    return completed
  }

  // The market a symbol resolves to, plus the exchange instance
  // that must serve it. A spot-confined adapter (Binance, whose
  // main spot host refuses this location) loads only spot markets
  // on its primary instance, so a perpetual symbol misses there —
  // it resolves instead through the unconfined side instance, the
  // same route Binance funding takes (the futures host answers
  // from the production location; measured 2027-01-02). Before
  // this routing, a Binance futures chart died with a 502: the
  // symbol is searchable in the registry catalogue, but the pinned
  // adapter could not see its market at all.
  private async _routeFor(
    symbolId: string,
  ): Promise<Result<{ market: MarketInterface; exchange: Exchange }, Error>> {
    const markets = await this._loadMarkets()
    if (!markets.ok) {
      return markets
    }
    const market = markets.value[symbolId]
    if (market !== undefined) {
      const exchange = await this._restExchange()
      if (!exchange.ok) {
        return exchange
      }
      return ok({ market, exchange: exchange.value })
    }
    if (this._config.spotApiUrl === undefined) {
      return err(new Error(`${this._config.exchangeId} does not serve symbol ${symbolId}`))
    }
    const swapMarkets = await this._loadSwapMarkets()
    if (!swapMarkets.ok) {
      return swapMarkets
    }
    const swapMarket = swapMarkets.value[symbolId]
    if (swapMarket === undefined) {
      return err(new Error(`${this._config.exchangeId} does not serve symbol ${symbolId}`))
    }
    const swapExchange = await this._swapRestExchange()
    if (!swapExchange.ok) {
      return swapExchange
    }
    return ok({ market: swapMarket, exchange: swapExchange.value })
  }

  private _loadMarkets(): Promise<Result<Readonly<Record<string, MarketInterface>>, Error>> {
    if (this._markets === undefined) {
      this._markets = (async (): Promise<
        Result<Readonly<Record<string, MarketInterface>>, Error>
      > => {
        const attempted = await from(() => this._fetchMarkets(this._restExchange()))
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

  private _loadSwapMarkets(): Promise<Result<Readonly<Record<string, MarketInterface>>, Error>> {
    if (this._swapMarkets === undefined) {
      this._swapMarkets = (async (): Promise<
        Result<Readonly<Record<string, MarketInterface>>, Error>
      > => {
        const attempted = await from(() => this._fetchMarkets(this._swapRestExchange()))
        const result = attempted.ok ? attempted.value : attempted
        if (!result.ok) {
          this._swapMarkets = undefined
        }
        return result
      })()
    }
    return this._swapMarkets
  }

  private async _fetchMarkets(
    exchangePromise: Promise<Result<Exchange, Error>>,
  ): Promise<Result<Readonly<Record<string, MarketInterface>>, Error>> {
    const exchange = await exchangePromise
    if (!exchange.ok) {
      return exchange
    }
    const loaded = await this._withRetries(() => exchange.value.loadMarkets())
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
        const attempted = await from(() => this._createRestExchange(true))
        const result = attempted.ok ? attempted.value : attempted
        if (!result.ok) {
          this._exchange = undefined
        }
        return result
      })()
    }
    return this._exchange
  }

  private _swapRestExchange(): Promise<Result<Exchange, Error>> {
    if (this._swapExchange === undefined) {
      this._swapExchange = (async (): Promise<Result<Exchange, Error>> => {
        const attempted = await from(() => this._createRestExchange(false))
        const result = attempted.ok ? attempted.value : attempted
        if (!result.ok) {
          this._swapExchange = undefined
        }
        return result
      })()
    }
    return this._swapExchange
  }

  private async _createRestExchange(confined: boolean): Promise<Result<Exchange, Error>> {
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
    if (confined && this._config.spotApiUrl !== undefined) {
      options.urls = { api: { public: this._config.spotApiUrl } }
      options.options = { fetchMarkets: { types: ['spot'] } }
    }
    const exchange = new constructor(options)
    const loaded = await from(() => exchange.loadProxyModules())
    if (!loaded.ok) {
      return loaded
    }
    return ok(exchange)
  }

  private async _withRetries<T>(operation: () => Promise<T>): Promise<Result<T, Error>> {
    return withCcxtRetries(this._config.exchangeId, operation)
  }
}
