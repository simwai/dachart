// The per-user watchlist: symbols the user tracks, independent of layouts.
// Entries are unique per (user, symbol, source); the same ticker can appear
// once as crypto and once as a stock only when the sources differ.
// Ids are numeric inside the server; the HTTP boundary renders them as
// opaque strings on the wire (see shared/api-types).

import { err, ok, type Result } from "super-result"
import { MoreThan, type FindOptionsWhere, type Repository } from "typeorm"

import type { SymbolRef } from "../../shared/candle.js"
import { epochSecondsNow, type Database } from "../db/client.js"
import { WatchlistItemEntity } from "../db/entities.js"
import { HttpProblem } from "../errors.js"
import { cutPage, type Page, type PageRequest } from "./pagination.js"

/** One watchlist entry as the service returns it (wire view: WatchlistItemView). */
export interface WatchlistItemRecord {
  readonly id: number
  readonly symbolId: string
  readonly source: "bybit" | "yahoo"
  readonly createdAt: string
}

function toRecord(row: WatchlistItemEntity): WatchlistItemRecord {
  return {
    id: row.id,
    symbolId: row.symbolId,
    source: row.source === "bybit" ? "bybit" : "yahoo",
    createdAt: row.createdAt,
  }
}

export class WatchlistService {
  private readonly _db: Database

  constructor(db: Database) {
    this._db = db
  }

  /**
   * One page of the user's watchlist in the order entries were added
   * (by id, ascending) so cursor pages are stable.
   */
  async list(userId: number, page: PageRequest): Promise<Page<WatchlistItemRecord>> {
    const where: FindOptionsWhere<WatchlistItemEntity> = { userId }
    if (page.cursor !== undefined) {
      where.id = MoreThan(page.cursor)
    }
    const rows = await this._items().find({
      where,
      order: { id: "ASC" },
      take: page.limit + 1,
    })
    const cut = cutPage(rows, page.limit)
    return { items: cut.items.map(toRecord), nextCursor: cut.nextCursor }
  }

  async add(userId: number, ref: SymbolRef): Promise<Result<WatchlistItemRecord, HttpProblem>> {
    const items = this._items()
    const existing = await items.findOne({
      where: { userId, symbolId: ref.symbolId, source: ref.source },
      select: { id: true },
    })
    if (existing) {
      return err(
        new HttpProblem(409, "Already Watched", "This symbol is already on the watchlist."),
      )
    }
    const row = await items.save({
      userId,
      symbolId: ref.symbolId,
      source: ref.source,
      createdAt: epochSecondsNow(),
    })
    if (!row) {
      return err(new HttpProblem(500, "Watchlist Not Saved", "The entry could not be added."))
    }
    return ok(toRecord(row))
  }

  async remove(userId: number, itemId: number): Promise<Result<void, HttpProblem>> {
    const deleted = await this._items().delete({ id: itemId, userId })
    if (!deleted.affected) {
      return err(
        new HttpProblem(
          404,
          "Watchlist Entry Not Found",
          "No watchlist entry with this id exists.",
        ),
      )
    }
    return ok(undefined)
  }

  private _items(): Repository<WatchlistItemEntity> {
    return this._db.getRepository(WatchlistItemEntity)
  }
}
