// The per-user watchlist: symbols the user tracks, independent of layouts.
// Entries are unique per (user, symbol, source); the same ticker can appear
// once as crypto and once as a stock only when the sources differ.

import { and, asc, eq } from "drizzle-orm";
import { err, ok, type Result } from "super-result";

import type { WatchlistItemView } from "../../shared/api-types.js";
import type { SymbolRef } from "../../shared/candle.js";
import { epochSecondsNow, type Database } from "../db/client.js";
import { watchlistItem, type WatchlistItemRow } from "../db/schema.js";
import { HttpProblem } from "../errors.js";

function toView(row: WatchlistItemRow): WatchlistItemView {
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

  /** The user's watchlist in the order entries were added. */
  async list(userId: number): Promise<WatchlistItemView[]> {
    const rows = await this._db
      .select()
      .from(watchlistItem)
      .where(eq(watchlistItem.userId, userId))
      .orderBy(asc(watchlistItem.id));
    return rows.map(toView);
  }

  async add(userId: number, ref: SymbolRef): Promise<Result<WatchlistItemView, HttpProblem>> {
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
    return ok(toView(row));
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
