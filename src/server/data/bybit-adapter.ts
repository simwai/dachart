// Bybit adapter via CCXT (TS): REST history + the Pro WebSocket exchange
// factory used by the live stream.
//
// Environment configuration proven by the Phase 0 data spike (spikes/data):
// - api.bybit.com can be geo-blocked; the REST host is configuration
//   (DACHART_BYBIT_HOSTNAME, e.g. the manepa.jp mirror), never code.
// - Egress proxies are passed explicitly (httpsProxy/wssProxy) and the proxy
//   modules are loaded, or CCXT silently ignores them.
// - The mirror has no stream host, so WS URLs stay pinned to stream.bybit.com.

import ccxt, { type Exchange } from "ccxt";
import { err, from, ok, type Result } from "super-result";

import type { SymbolHit } from "../../shared/api-types.js";
import type { Candle } from "../../shared/candle.js";

const WS_PUBLIC_URLS = {
  spot: "wss://stream.bybit.com/v5/public/spot",
  inverse: "wss://stream.bybit.com/v5/public/inverse",
  option: "wss://stream.bybit.com/v5/public/option",
  linear: "wss://stream.bybit.com/v5/public/linear",
};

export interface BybitAdapterConfig {
  readonly hostname: string;
  readonly httpsProxy: string | undefined;
}

/** Phase 1 scope: USDT perpetuals, symbol id "BTCUSDT" -> "BTC/USDT:USDT". */
export function toUnifiedSymbol(symbolId: string): string {
  if (symbolId.endsWith("USDT")) {
    return `${symbolId.slice(0, -4)}/USDT:USDT`;
  }
  return symbolId;
}

type OhlcvRow = readonly (number | undefined)[];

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
  };
}

interface MarketShape {
  readonly base?: string;
  readonly quote?: string;
  readonly settle?: string;
  readonly type?: string;
  readonly linear?: boolean;
  readonly active?: boolean;
}

/** The USDT-perpetual universe as search hits, from a CCXT market map. */
export function perpetualHits(markets: Readonly<Record<string, MarketShape>>): SymbolHit[] {
  const hits: SymbolHit[] = [];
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
      });
    }
  }
  return hits.sort((a, b) => a.symbolId.localeCompare(b.symbolId));
}

export class BybitAdapter {
  private readonly _config: BybitAdapterConfig;
  private _perpetuals: readonly SymbolHit[] | undefined;
  private _perpetualsLoading: Promise<Result<readonly SymbolHit[], Error>> | undefined;

  constructor(config: BybitAdapterConfig) {
    this._config = config;
  }

  /** Build a REST exchange with the spike-proven options, proxy modules loaded. */
  private async _createRestExchange(): Promise<Result<Exchange, Error>> {
    // Proxy keys are only set when a proxy exists: CCXT's constructor type
    // rejects explicit undefined under exactOptionalPropertyTypes.
    const options: { enableRateLimit: boolean; hostname: string; httpsProxy?: string } = {
      enableRateLimit: true,
      hostname: this._config.hostname,
    };
    if (this._config.httpsProxy !== undefined) {
      options.httpsProxy = this._config.httpsProxy;
    }
    const exchange = new ccxt.bybit(options);
    const loaded = await from(() => exchange.loadProxyModules());
    if (!loaded.ok) {
      return loaded;
    }
    return ok(exchange);
  }

  /** Fetch the newest `limit` REST candles for a symbol/timeframe. */
  async fetchHistory(
    symbolId: string,
    timeframe: string,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const created = await this._createRestExchange();
    if (!created.ok) {
      return created;
    }
    const fetched = await from(() =>
      created.value.fetchOHLCV(toUnifiedSymbol(symbolId), timeframe, undefined, limit),
    );
    if (!fetched.ok) {
      return fetched;
    }
    return {
      ok: true,
      value: fetched.value.map((row) => toCandle(row, symbolId, timeframe)),
    };
  }

  /**
   * Search the USDT-perpetual universe by ticker substring. The market list
   * loads once per adapter and is cached; concurrent first calls share it.
   */
  async searchPerpetuals(
    query: string,
    limit: number,
  ): Promise<Result<readonly SymbolHit[], Error>> {
    const all = await this._loadPerpetuals();
    if (!all.ok) {
      return all;
    }
    const needle = query.toUpperCase();
    const matches = all.value.filter((hit) => hit.symbolId.includes(needle));
    return ok(matches.slice(0, limit));
  }

  private async _loadPerpetuals(): Promise<Result<readonly SymbolHit[], Error>> {
    if (this._perpetuals) {
      return ok(this._perpetuals);
    }
    if (!this._perpetualsLoading) {
      this._perpetualsLoading = (async (): Promise<Result<readonly SymbolHit[], Error>> => {
        const created = await this._createRestExchange();
        if (!created.ok) {
          return err(created.error);
        }
        const loaded = await from(() => created.value.loadMarkets());
        if (!loaded.ok) {
          return err(loaded.error);
        }
        const markets = created.value.markets;
        if (!markets) {
          return err(new Error("bybit market list was empty after loadMarkets"));
        }
        const hits = perpetualHits(markets);
        if (hits.length === 0) {
          return err(new Error("bybit market list contained no USDT perpetuals"));
        }
        this._perpetuals = hits;
        return ok(hits);
      })();
      // A failed load is not cached: the next search retries the exchange.
      const reset = (): void => {
        this._perpetualsLoading = undefined;
      };
      this._perpetualsLoading.then((result) => {
        if (!result.ok) {
          reset();
        }
      }, reset);
    }
    return this._perpetualsLoading;
  }

  /** Create a configured CCXT Pro exchange for WebSocket watching. */
  async createProExchange(): Promise<Result<Exchange, Error>> {
    const options: Record<string, unknown> = {
      enableRateLimit: true,
      hostname: this._config.hostname,
      urls: { api: { ws: { public: WS_PUBLIC_URLS } } },
    };
    if (this._config.httpsProxy !== undefined) {
      options["httpsProxy"] = this._config.httpsProxy;
      options["wssProxy"] = this._config.httpsProxy;
    }
    // The cast is deliberate: CCXT's public constructor typing cannot express
    // the WS URL override map; this exact option shape is the one the Phase 0
    // data spike proved against the live API (spikes/data/src/bybit.ts).
    const exchange = new ccxt.pro.bybit(options as ConstructorParameters<typeof ccxt.bybit>[0]);
    const loaded = await from(() => exchange.loadProxyModules());
    if (!loaded.ok) {
      return loaded;
    }
    return { ok: true, value: exchange };
  }
}

/** Map one raw CCXT OHLCV row (as emitted by watchOHLCV) to a Candle. */
export function watchedRowToCandle(row: OhlcvRow, symbolId: string, timeframe: string): Candle {
  return toCandle(row, symbolId, timeframe);
}
