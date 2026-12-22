// Candle store: the local candle cache every read goes through.
// Reads are served from the database; a series that is missing or stale is
// refreshed from its adapter and upserted, so downstream code only ever sees
// the frozen Candle shape (PLAN.md: one candle format over a local store).

import { and, desc, eq, sql } from "drizzle-orm";
import { err, ok, type Result } from "super-result";

import { timeframeMs, type Candle, type CandleSource } from "../../shared/candle.js";
import { epochSecondsNow, type Database } from "../db/client.js";
import { candle } from "../db/schema.js";
import type { BybitAdapter } from "./bybit-adapter.js";
import type { YahooAdapter } from "./yahoo-adapter.js";

/** A stock series counts as fresh for a day; crypto for two bar durations. */
const STOCK_FRESH_MS = 24 * 60 * 60 * 1000;

interface SeriesKey {
  readonly symbolId: string;
  readonly timeframe: string;
  readonly source: CandleSource;
}

function rowToCandle(row: typeof candle.$inferSelect): Candle {
  return {
    timeMs: row.timeMs,
    open: row.open,
    high: row.high,
    low: row.low,
    close: row.close,
    volume: row.volume,
    symbolId: row.symbolId,
    timeframe: row.timeframe,
    source: row.source === "bybit" ? "bybit" : "yahoo",
  };
}

export class CandleStore {
  private readonly _db: Database;
  private readonly _bybit: BybitAdapter;
  private readonly _yahoo: YahooAdapter;

  constructor(db: Database, bybit: BybitAdapter, yahoo: YahooAdapter) {
    this._db = db;
    this._bybit = bybit;
    this._yahoo = yahoo;
  }

  /** Crypto history (Bybit), refreshed when the cached tail is stale. */
  async cryptoHistory(
    symbolId: string,
    timeframe: string,
    limit: number,
  ): Promise<Result<readonly Candle[], Error>> {
    const key: SeriesKey = { symbolId, timeframe, source: "bybit" };
    const cached = await this._readSeries(key, limit);
    const step = timeframeMs(timeframe) ?? 0;
    const newest = cached[cached.length - 1];
    const fresh = newest !== undefined && Date.now() - newest.timeMs < step * 2;
    if (cached.length >= limit || fresh) {
      return ok(cached);
    }
    const fetched = await this._bybit.fetchHistory(symbolId, timeframe, limit);
    if (!fetched.ok) {
      // A stale cache is better than no chart; only fail when we have nothing.
      return cached.length > 0 ? ok(cached) : fetched;
    }
    await this._upsertSeries(key, fetched.value);
    return ok(await this._readSeries(key, limit));
  }

  /** Stock daily history (Yahoo), refreshed when older than a day. */
  async stockDailyHistory(symbolId: string): Promise<Result<readonly Candle[], Error>> {
    const key: SeriesKey = { symbolId, timeframe: "1d", source: "yahoo" };
    const cached = await this._readSeries(key, 500);
    const newest = cached[cached.length - 1];
    if (newest && Date.now() - newest.timeMs < STOCK_FRESH_MS) {
      return ok(cached);
    }
    const fetched = await this._yahoo.fetchDailyHistory(symbolId);
    if (!fetched.ok) {
      return cached.length > 0 ? ok(cached) : fetched;
    }
    await this._upsertSeries(key, fetched.value);
    const stored = await this._readSeries(key, 500);
    return stored.length > 0 ? ok(stored) : err(new Error("stock series stored no candles"));
  }

  private async _readSeries(key: SeriesKey, limit: number): Promise<Candle[]> {
    const rows = await this._db
      .select()
      .from(candle)
      .where(
        and(
          eq(candle.symbolId, key.symbolId),
          eq(candle.timeframe, key.timeframe),
          eq(candle.source, key.source),
        ),
      )
      .orderBy(desc(candle.timeMs))
      .limit(limit);
    return rows.reverse().map(rowToCandle);
  }

  private async _upsertSeries(key: SeriesKey, candles: readonly Candle[]): Promise<void> {
    if (candles.length === 0) {
      return;
    }
    const now = epochSecondsNow();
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
    }));
    // One batched upsert; the unique index makes refetches idempotent.
    await this._db
      .insert(candle)
      .values(values)
      .onConflictDoUpdate({
        target: [candle.symbolId, candle.timeframe, candle.source, candle.timeMs],
        set: {
          open: sql`excluded.open`,
          high: sql`excluded.high`,
          low: sql`excluded.low`,
          close: sql`excluded.close`,
          volume: sql`excluded.volume`,
        },
      });
  }
}
