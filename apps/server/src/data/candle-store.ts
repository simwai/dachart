import { inject, injectable } from 'tsyringe'
import {
  BYBIT_ADAPTER,
  CANDLE_ADAPTER_RESOLVER,
  CCXT_ADAPTERS,
  DATA_SOURCE_PLUGINS,
  DATABASE,
  YAHOO_ADAPTER,
} from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'

import { LessThanOrEqual, type Repository } from 'typeorm'

import { parseCandleSource, STOCK_TIMEFRAMES, timeframeMs } from '@dachart/shared/candle-helpers.js'
import { type Candle } from '@dachart/shared/candle.interface.js'
import { type CandleSource } from '@dachart/shared/candle-schemas.js'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'

import { CandleEntity } from '../db/candle-entity.js'

import { DataSourceRegistry } from './data-source-registry.js'
import type { DataSourcePlugin } from './data-source-plugin.interface.js'
import type { MarketDataAdapter } from './market-data-adapter.interface.js'
import { bybitPlugin, ccxtPlugin, yahooPlugin } from './wired-data-source-plugins.js'

const STOCK_FRESH_MS = 24 * 60 * 60 * 1000

// Five years of daily bars is ~1,260 rows; the read cap must cover the
// whole Yahoo window or the cache would silently truncate it to the
// newest rows.
const STOCK_HISTORY_LIMIT = 1500

const STOCK_DEEP_ENOUGH_BARS = 1000

interface SeriesKey {
  readonly symbolId: string
  readonly timeframe: string
  readonly source: CandleSource
}

function rowToCandle(row: CandleEntity): Candle {
  return {
    timeMs: row.timeMs,
    open: row.open,
    high: row.high,
    low: row.low,
    close: row.close,
    volume: row.volume,
    symbolId: row.symbolId,
    timeframe: row.timeframe,
    // Stored sources are written only from validated adapter output, so
    // an unparseable value cannot occur; the fallback exists solely to
    // keep the row readable if the column is ever edited by hand.
    source: parseCandleSource(row.source) ?? 'bybit',
  }
}

@injectable()
export class CandleStore {
  private readonly _db: Database
  private readonly _crypto: ReadonlyMap<CandleSource, MarketDataAdapter>
  private readonly _credentialGated: ReadonlySet<CandleSource>
  private readonly _yahoo: MarketDataAdapter
  private readonly _adapterResolver:
    ((source: CandleSource) => MarketDataAdapter | undefined) | undefined

  constructor(
    @inject(DATABASE) db: Database,
    @inject(BYBIT_ADAPTER) bybit: MarketDataAdapter,
    @inject(YAHOO_ADAPTER) yahoo: MarketDataAdapter,
    @inject(CCXT_ADAPTERS) ccxtAdapters: readonly MarketDataAdapter[] = [],
    // Resolves sources beyond the explicitly wired adapters — the
    // exchange registry's on-demand adapters for the CCXT long tail.
    @inject(CANDLE_ADAPTER_RESOLVER)
    adapterResolver?: (source: CandleSource) => MarketDataAdapter | undefined,
    // The datasource plugin list is the registry this store routes
    // through: the wired adapters above are registered into it as
    // their plugins, and any further plugin with an adapter joins the
    // candle map without a wiring change here.
    @inject(DATA_SOURCE_PLUGINS) plugins: readonly DataSourcePlugin[] = [],
  ) {
    this._db = db
    const registry = new DataSourceRegistry()
    registry.register(bybitPlugin(bybit))
    for (const adapter of ccxtAdapters) {
      registry.register(ccxtPlugin(adapter))
    }
    registry.register(yahooPlugin(yahoo))
    for (const plugin of plugins) {
      registry.register(plugin)
    }
    this._crypto = new Map<CandleSource, MarketDataAdapter>(
      registry
        .plugins()
        .filter((plugin) => plugin.serves === 'candles' && plugin.adapter !== undefined)
        .map((plugin): [CandleSource, MarketDataAdapter] => [
          plugin.source,
          plugin.adapter as MarketDataAdapter,
        ]),
    )
    this._credentialGated = new Set<CandleSource>(
      registry
        .plugins()
        .filter((plugin) => plugin.credential !== undefined)
        .map((plugin) => plugin.source),
    )
    const stocks = registry.plugins().find((plugin) => plugin.serves === 'stocks')
    this._yahoo = stocks?.adapter ?? yahoo
    this._adapterResolver = adapterResolver
  }

  async cryptoHistory(
    symbolId: string,
    timeframe: string,
    limit: number,
    source: CandleSource = 'bybit',
    userId?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const adapter = this._crypto.get(source) ?? this._adapterResolver?.(source)
    if (adapter === undefined) {
      return err(new Error(`no crypto adapter serves source ${source}`))
    }
    const key: SeriesKey = { symbolId, timeframe, source }
    // A credential-gated source is licensed to the requesting user's
    // own account, so the shared cache must never answer for it: the
    // adapter is asked first, with the user id, and its refusal (no
    // credential, rejected token) is the answer -- serving bars an
    // earlier user fetched would hand one account's licensed feed to
    // everyone.
    if (this._credentialGated.has(source)) {
      const fetched = await adapter.fetchCandles(symbolId, timeframe, limit, userId)
      if (!fetched.ok) {
        return fetched
      }
      await this._upsertSeries(key, fetched.value)
      return ok(await this._readSeries(key, limit))
    }
    const cached = await this._readSeries(key, limit)
    const step = timeframeMs(timeframe) ?? 0
    const newest = cached[cached.length - 1]
    const fresh = newest !== undefined && Date.now() - newest.timeMs < step * 2
    // The fetch is skippable only when the cache is both complete and
    // fresh: a short cache (a partial first fill) whose newest bar is
    // recent would otherwise be served as-is until it went stale, and
    // the chart would show a handful of bars for hours.
    if (cached.length >= limit && fresh) {
      return ok(cached)
    }
    const fetched = await adapter.fetchCandles(symbolId, timeframe, limit, userId)
    if (!fetched.ok) {
      // A stale cache is better than no chart; only fail when we have nothing.
      return cached.length > 0 ? ok(cached) : fetched
    }
    await this._upsertSeries(key, fetched.value)
    return ok(await this._readSeries(key, limit))
  }

  // The page of bars ending at or before endMs: chart backfill asks
  // for the page immediately before the oldest bar it already holds.
  // The cache answers alone only when it provably holds a full page;
  // a short cache may just be the tail of the latest load.
  async cryptoHistoryBefore(
    symbolId: string,
    timeframe: string,
    limit: number,
    endMs: number,
    source: CandleSource = 'bybit',
    userId?: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const adapter = this._crypto.get(source) ?? this._adapterResolver?.(source)
    if (adapter === undefined) {
      return err(new Error(`no crypto adapter serves source ${source}`))
    }
    if (adapter.fetchCandlesBefore === undefined) {
      return err(new Error(`source ${source} cannot serve older candle pages`))
    }
    const step = timeframeMs(timeframe) ?? 0
    const key: SeriesKey = { symbolId, timeframe, source }
    // Credential-gated sources follow the cryptoHistory rule: the
    // adapter authorizes first, the cache never answers alone.
    if (this._credentialGated.has(source)) {
      const fetched = await adapter.fetchCandlesBefore(symbolId, timeframe, endMs, limit, userId)
      if (!fetched.ok) {
        return fetched
      }
      await this._upsertSeries(key, fetched.value)
      return ok(await this._readSeriesBefore(key, limit, endMs, step))
    }
    const cached = await this._readSeriesBefore(key, limit, endMs, step)
    if (cached.length >= limit) {
      return ok(cached)
    }
    const fetched = await adapter.fetchCandlesBefore(symbolId, timeframe, endMs, limit, userId)
    if (!fetched.ok) {
      return cached.length > 0 ? ok(cached) : fetched
    }
    await this._upsertSeries(key, fetched.value)
    return ok(await this._readSeriesBefore(key, limit, endMs, step))
  }

  // Stock history on any timeframe Yahoo serves. The daily series
  // keeps its deep-cache rule (its window is years, so depth has to
  // be proven, not inferred from freshness); intraday series follow
  // the crypto rule — complete and fresh, or refetch — because their
  // windows are short enough that a refetch stays cheap.
  async stockHistory(
    symbolId: string,
    timeframe: string,
    limit: number = STOCK_HISTORY_LIMIT,
  ): Promise<Result<readonly Candle[], Error>> {
    if (!STOCK_TIMEFRAMES.includes(timeframe)) {
      return err(
        new Error(
          `yahoo serves no ${timeframe} stock candles (serves ${STOCK_TIMEFRAMES.join(', ')})`,
        ),
      )
    }
    if (timeframe === '1d') {
      return this._stockDailyHistory(symbolId, limit)
    }
    const key: SeriesKey = { symbolId, timeframe, source: 'yahoo' }
    const cached = await this._readSeries(key, limit)
    const step = timeframeMs(timeframe) ?? 0
    const newest = cached[cached.length - 1]
    const fresh = newest !== undefined && Date.now() - newest.timeMs < step * 2
    if (cached.length >= limit && fresh) {
      return ok(cached)
    }
    const fetched = await this._yahoo.fetchCandles(symbolId, timeframe, limit)
    if (!fetched.ok) {
      return cached.length > 0 ? ok(cached) : fetched
    }
    await this._upsertSeries(key, fetched.value)
    return ok(await this._readSeries(key, limit))
  }

  // The stock twin of cryptoHistoryBefore: the page of bars ending at
  // or before endMs, from the cache alone only when it provably holds
  // a full page.
  async stockHistoryBefore(
    symbolId: string,
    timeframe: string,
    limit: number,
    endMs: number,
  ): Promise<Result<readonly Candle[], Error>> {
    if (!STOCK_TIMEFRAMES.includes(timeframe)) {
      return err(
        new Error(
          `yahoo serves no ${timeframe} stock candles (serves ${STOCK_TIMEFRAMES.join(', ')})`,
        ),
      )
    }
    if (this._yahoo.fetchCandlesBefore === undefined) {
      return err(new Error('the yahoo adapter cannot serve older candle pages'))
    }
    const step = timeframeMs(timeframe) ?? 0
    const key: SeriesKey = { symbolId, timeframe, source: 'yahoo' }
    const cached = await this._readSeriesBefore(key, limit, endMs, step)
    if (cached.length >= limit) {
      return ok(cached)
    }
    const fetched = await this._yahoo.fetchCandlesBefore(symbolId, timeframe, endMs, limit)
    if (!fetched.ok) {
      return cached.length > 0 ? ok(cached) : fetched
    }
    await this._upsertSeries(key, fetched.value)
    return ok(await this._readSeriesBefore(key, limit, endMs, step))
  }

  async stockDailyHistory(symbolId: string): Promise<Result<readonly Candle[], Error>> {
    return this._stockDailyHistory(symbolId, STOCK_HISTORY_LIMIT)
  }

  private async _stockDailyHistory(
    symbolId: string,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const key: SeriesKey = { symbolId, timeframe: '1d', source: 'yahoo' }
    const cached = await this._readSeries(key, STOCK_HISTORY_LIMIT)
    const newest = cached[cached.length - 1]
    // Freshness alone does not prove depth: a cache written by a
    // shallower history window has a current newest bar but is missing
    // the older years, so the shortcut also requires a deep cache. A
    // genuinely young listing stays below the bar and refetches, which
    // costs one upstream call per view and stays correct.
    const deepEnough = cached.length >= STOCK_DEEP_ENOUGH_BARS
    if (newest && deepEnough && Date.now() - newest.timeMs < STOCK_FRESH_MS) {
      return ok(cached.slice(Math.max(0, cached.length - limit)))
    }
    const fetched = await this._yahoo.fetchCandles(symbolId, '1d')
    if (!fetched.ok) {
      return cached.length > 0 ? ok(cached.slice(Math.max(0, cached.length - limit))) : fetched
    }
    await this._upsertSeries(key, fetched.value)
    const stored = await this._readSeries(key, limit)
    return stored.length > 0 ? ok(stored) : err(new Error('stock series stored no candles'))
  }

  private async _readSeriesBefore(
    key: SeriesKey,
    limit: number,
    endMs: number,
    step: number,
  ): Promise<Candle[]> {
    const rows = await this._candles().find({
      where: {
        symbolId: key.symbolId,
        timeframe: key.timeframe,
        source: key.source,
        timeMs: LessThanOrEqual(endMs - step),
      },
      order: { timeMs: 'DESC' },
      take: limit,
    })
    return rows.reverse().map(rowToCandle)
  }

  private async _readSeries(key: SeriesKey, limit: number): Promise<Candle[]> {
    const rows = await this._candles().find({
      where: { symbolId: key.symbolId, timeframe: key.timeframe, source: key.source },
      order: { timeMs: 'DESC' },
      take: limit,
    })
    return rows.reverse().map(rowToCandle)
  }

  private async _upsertSeries(key: SeriesKey, candles: readonly Candle[]): Promise<void> {
    if (candles.length === 0) {
      return
    }
    const now = epochSecondsNow()
    const values = candles.map((entry) => ({
      symbolId: key.symbolId,
      timeframe: key.timeframe,
      source: key.source,
      timeMs: entry.timeMs,
      open: entry.open,
      high: entry.high,
      low: entry.low,
      close: entry.close,
      volume: entry.volume,
      createdAt: now,
    }))
    // Refetches are idempotent: on conflict only the OHLCV values move, so
    // the stored bar keeps its original created_at.
    await this._candles()
      .createQueryBuilder()
      .insert()
      .into(CandleEntity)
      .values(values)
      .orUpdate(
        ['open', 'high', 'low', 'close', 'volume'],
        ['symbol_id', 'timeframe', 'source', 'time_ms'],
      )
      .execute()
  }

  private _candles(): Repository<CandleEntity> {
    return this._db.getRepository(CandleEntity)
  }
}
