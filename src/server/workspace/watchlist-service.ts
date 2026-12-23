// The per-user watchlist: symbols the user tracks, independent of layouts.
// Entries are unique per (user, symbol, source); the same ticker can appear
// once as crypto and once as a stock only when the sources differ.
// Ids are numeric inside the server; the HTTP boundary renders them as
// opaque strings on the wire (see shared/api-types).

import { and, asc, eq, gt } from "drizzle-orm";
import { err, ok, type Result } from "super-result";

import type { SymbolRef } from "../../shared/candle.js";
import { epochSecondsNow, type Database } from "../db/client.js";
import { watchlistItem, type WatchlistItemRow } from "../db/schema.js";
import { HttpProblem } from "../errors.js";
import { cutPage, type Page, type PageRequest } from "./pagination.js";

/** One watchlist entry as the service returns it (wire view: WatchlistItemView). */
export interface WatchlistItemRecord {
  readonly id: number;
  readonly symbolId: string;
  readonly source: "bybit" | "yahoo";
  readonly createdAt: string;
}

function toRecord(row: WatchlistItemRow): WatchlistItemRecord {
  return {
    id: row.id,
    symbolId: row.symbolId,
    source: row.source === "bybit" ? "bybit" : "yahoo",
    createdAt: row.createdAt,
  };
}

export class WatchlistService {
  private readonly _db: Database;

  constructor(db: Database) {
    this._db = db;
  }

  /**
   * One page of the user's watchlist in the order entries were added
   * (by id, ascending) so cursor pages are stable.
   */
  async list(userId: number, page: PageRequest): Promise<Page<WatchlistItemRecord>> {
    const rows = await this._db
      .select()
      .from(watchlistItem)
      .where(
        and(
          eq(watchlistItem.userId, userId),
          page.cursor !== undefined ? gt(watchlistItem.id, page.cursor) : undefined,
        ),
      )
      .orderBy(asc(watchlistItem.id))
      .limit(page.limit + 1);
    const cut = cutPage(rows, page.limit);
    return { items: cut.items.map(toRecord), nextCursor: cut.nextCursor };
  }

  async add(userId: number, ref: SymbolRef): Promise<Result<WatchlistItemRecord, HttpProblem>> {
    const existing = await this._db
      .select({ id: watchlistItem.id })
      .from(watchlistItem)
      .where(
        and(
          eq(watchlistItem.userId, userId),
          eq(watchlistItem.symbolId, ref.symbolId),
          eq(watchlistItem.source, ref.source),
        ),
      )
      .limit(1);
    if (existing.length > 0) {
      return err(
        new HttpProblem(409, "Already Watched", "This symbol is already on the watchlist."),
      );
    }
    const inserted = await this._db
      .insert(watchlistItem)
      .values({
        userId,
        symbolId: ref.symbolId,
        source: ref.source,
        createdAt: epochSecondsNow(),
      })
      .returning();
    const row = inserted[0];
    if (!row) {
      return err(new HttpProblem(500, "Watchlist Not Saved", "The entry could not be added."));
    }
    return ok(toRecord(row));
  }

  async remove(userId: number, itemId: number): Promise<Result<void, HttpProblem>> {
    const deleted = await this._db
      .delete(watchlistItem)
      .where(and(eq(watchlistItem.id, itemId), eq(watchlistItem.userId, userId)))
      .returning({ id: watchlistItem.id });
    if (deleted.length === 0) {
      return err(
        new HttpProblem(
          404,
          "Watchlist Entry Not Found",
          "No watchlist entry with this id exists.",
        ),
      );
    }
    return ok(undefined);
  }
}
