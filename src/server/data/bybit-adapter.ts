// api.bybit.com can be geo-blocked, so the REST host is configuration
// (DACHART_BYBIT_HOSTNAME, e.g. the manepa.jp mirror), never code. The
// mirror has no stream host, so WS URLs stay pinned to stream.bybit.com.
// Egress proxies must be passed explicitly and their modules loaded, or
// CCXT silently ignores them.
import ccxt, { type Exchange } from "ccxt"
import { err, from, ok, type Result } from "super-result"

import type { SymbolHit } from "../../shared/api-types.js"
import type { Candle, CandleSource } from "../../shared/candle.js"
import type { MarketDataAdapter } from "./market-data-adapter.js"

const WS_PUBLIC_URLS = {
  spot: "wss://stream.bybit.com/v5/public/spot",
  inverse: "wss://stream.bybit.com/v5/public/inverse",
  option: "wss://stream.bybit.com/v5/public/option",
  linear: "wss://stream.bybit.com/v5/public/linear",
}

export interface BybitAdapterConfig {
  readonly hostname: string
  readonly httpsProxy: string | undefined
}

export function toUnifiedSymbol(symbolId: string): string {
  if (symbolId.endsWith("USDT")) {
    return `${symbolId.slice(0, -4)}/USDT:USDT`
  }
  return symbolId
}

type OhlcvRow = readonly (number | undefined)[]

function toCandle(row: OhlcvRow, symbolId: string, timeframe: string): Candle {
  return {
    timeMs: row[0] ?? 0,
    open: row[1] ?? 0,
    high: row[2] ?? 0,
    low: row[3] ?? 0,
    close: row[4] ?? 0,
    volume: row[5] ?? 0,
    symbolId,
    timeframe,
    source: "bybit",
  }
}

interface MarketShape {
  readonly base?: string
  readonly quote?: string
  readonly settle?: string
  readonly type?: string
  readonly linear?: boolean
  readonly active?: boolean
}

export function perpetualHits(markets: Readonly<Record<string, MarketShape>>): SymbolHit[] {
  const hits: SymbolHit[] = []
  for (const market of Object.values(markets)) {
    if (
      market.type === "swap" &&
      market.linear === true &&
      market.quote === "USDT" &&
      market.settle === "USDT" &&
      market.active !== false &&
      typeof market.base === "string" &&
      market.base.length > 0
    ) {
      hits.push({
        symbolId: `${market.base}USDT`,
        source: "bybit",
        label: `${market.base} / USDT · Perpetual`,
      })
    }
  }
  return hits.sort((a, b) => a.symbolId.localeCompare(b.symbolId))
}

export class BybitAdapter implements MarketDataAdapter {
  readonly source: CandleSource = "bybit"

  private readonly _config: BybitAdapterConfig
  private _perpetuals: readonly SymbolHit[] | undefined
  private _perpetualsLoading: Promise<Result<readonly SymbolHit[], Error>> | undefined

  constructor(config: BybitAdapterConfig) {
    this._config = config
  }

  private async _createRestExchange(): Promise<Result<Exchange, Error>> {
    // Proxy keys are only set when a proxy exists: CCXT's constructor type
    // rejects explicit undefined under exactOptionalPropertyTypes.
    const options: { enableRateLimit: boolean; hostname: string; httpsProxy?: string } = {
      enableRateLimit: true,
      hostname: this._config.hostname,
    }
    if (this._config.httpsProxy !== undefined) {
      options.httpsProxy = this._config.httpsProxy
    }
    const exchange = new ccxt.bybit(options)
    const loaded = await from(() => exchange.loadProxyModules())
    if (!loaded.ok) {
      return loaded
    }
    return ok(exchange)
  }

  async fetchCandles(
    symbolId: string,
    timeframe: string,
    limit?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const created = await this._createRestExchange()
    if (!created.ok) {
      return created
    }
    const fetched = await from(() =>
      created.value.fetchOHLCV(toUnifiedSymbol(symbolId), timeframe, undefined, limit),
    )
    if (!fetched.ok) {
      return fetched
    }
    return {
      ok: true,
      value: fetched.value.map((row) => toCandle(row, symbolId, timeframe)),
    }
  }

  async searchSymbols(query: string, limit: number): Promise<Result<readonly SymbolHit[], Error>> {
    const all = await this._loadPerpetuals()
    if (!all.ok) {
      return all
    }
    const needle = query.toUpperCase()
    const matches = all.value.filter((hit) => hit.symbolId.includes(needle))
    return ok(matches.slice(0, limit))
  }

  private async _loadPerpetuals(): Promise<Result<readonly SymbolHit[], Error>> {
    if (this._perpetuals) {
      return ok(this._perpetuals)
    }
    if (!this._perpetualsLoading) {
      this._perpetualsLoading = (async (): Promise<Result<readonly SymbolHit[], Error>> => {
        const attempted = await from(() => this._fetchPerpetuals())
        const result = attempted.ok ? attempted.value : attempted
        if (!result.ok) {
          // A failed load is not cached: the next search retries the exchange.
          this._perpetualsLoading = undefined
        }
        return result
      })()
    }
    return this._perpetualsLoading
  }

  private async _fetchPerpetuals(): Promise<Result<readonly SymbolHit[], Error>> {
    const created = await this._createRestExchange()
    if (!created.ok) {
      return created
    }
    const loaded = await from(() => created.value.loadMarkets())
    if (!loaded.ok) {
      return loaded
    }
    const markets = created.value.markets
    if (!markets) {
      return err(new Error("bybit market list was empty after loadMarkets"))
    }
    const hits = perpetualHits(markets)
    if (hits.length === 0) {
      return err(new Error("bybit market list contained no USDT perpetuals"))
    }
    this._perpetuals = hits
    return ok(hits)
  }

  async createProExchange(): Promise<Result<Exchange, Error>> {
    const options: Record<string, unknown> = {
      enableRateLimit: true,
      hostname: this._config.hostname,
      urls: { api: { ws: { public: WS_PUBLIC_URLS } } },
    }
    if (this._config.httpsProxy !== undefined) {
      options["httpsProxy"] = this._config.httpsProxy
      options["wssProxy"] = this._config.httpsProxy
    }
    // The cast is deliberate: CCXT's public constructor typing cannot express
    // the WS URL override map.
    const exchange = new ccxt.pro.bybit(options as ConstructorParameters<typeof ccxt.bybit>[0])
    const loaded = await from(() => exchange.loadProxyModules())
    if (!loaded.ok) {
      return loaded
    }
    return { ok: true, value: exchange }
  }
}

export function watchedRowToCandle(row: OhlcvRow, symbolId: string, timeframe: string): Candle {
  return toCandle(row, symbolId, timeframe)
}
