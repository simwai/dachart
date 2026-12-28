import { err, ok, type Result } from "super-result"
import type { Repository } from "typeorm"

import {
  parseCandleSource,
  timeframeMs,
  type Candle,
  type CandleSource,
} from "../../shared/candle.js"
import { epochSecondsNow, type Database } from "../db/client.js"
import { CandleEntity } from "../db/entities.js"
import type { MarketDataAdapter } from "./market-data-adapter.js"

const STOCK_FRESH_MS = 24 * 60 * 60 * 1000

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
    source: parseCandleSource(row.source) ?? "bybit",
  }
}

export class CandleStore {
  private readonly _db: Database
  private readonly _crypto: ReadonlyMap<CandleSource, MarketDataAdapter>
  private readonly _yahoo: MarketDataAdapter

  constructor(
    db: Database,
    bybit: MarketDataAdapter,
    yahoo: MarketDataAdapter,
    ccxtAdapters: readonly MarketDataAdapter[] = [],
  ) {
    this._db = db
    this._crypto = new Map<CandleSource, MarketDataAdapter>([
      ["bybit", bybit],
      ...ccxtAdapters.map((adapter): [CandleSource, MarketDataAdapter] => [
        adapter.source,
        adapter,
      ]),
    ])
    this._yahoo = yahoo
  }

  async cryptoHistory(
    symbolId: string,
    timeframe: string,
    limit: number,
    source: CandleSource = "bybit",
  ): Promise<Result<readonly Candle[], Error>> {
    const adapter = this._crypto.get(source)
    if (adapter === undefined) {
      return err(new Error(`no crypto adapter serves source ${source}`))
    }
    const key: SeriesKey = { symbolId, timeframe, source }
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
    const fetched = await adapter.fetchCandles(symbolId, timeframe, limit)
    if (!fetched.ok) {
      // A stale cache is better than no chart; only fail when we have nothing.
      return cached.length > 0 ? ok(cached) : fetched
    }
    await this._upsertSeries(key, fetched.value)
    return ok(await this._readSeries(key, limit))
  }

  async stockDailyHistory(symbolId: string): Promise<Result<readonly Candle[], Error>> {
    const key: SeriesKey = { symbolId, timeframe: "1d", source: "yahoo" }
    const cached = await this._readSeries(key, 500)
    const newest = cached[cached.length - 1]
    if (newest && Date.now() - newest.timeMs < STOCK_FRESH_MS) {
      return ok(cached)
    }
    const fetched = await this._yahoo.fetchCandles(symbolId, "1d")
    if (!fetched.ok) {
      return cached.length > 0 ? ok(cached) : fetched
    }
    await this._upsertSeries(key, fetched.value)
    const stored = await this._readSeries(key, 500)
    return stored.length > 0 ? ok(stored) : err(new Error("stock series stored no candles"))
  }

  private async _readSeries(key: SeriesKey, limit: number): Promise<Candle[]> {
    const rows = await this._candles().find({
      where: { symbolId: key.symbolId, timeframe: key.timeframe, source: key.source },
      order: { timeMs: "DESC" },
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
        ["open", "high", "low", "close", "volume"],
        ["symbol_id", "timeframe", "source", "time_ms"],
      )
      .execute()
  }

  private _candles(): Repository<CandleEntity> {
    return this._db.getRepository(CandleEntity)
  }
}
