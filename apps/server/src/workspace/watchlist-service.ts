import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'

import { MoreThan, type FindOptionsWhere, type Repository } from 'typeorm'

import type { SymbolRef } from '@dachart/shared/candle-schemas.js'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'

import { WatchlistItemEntity } from '../db/watchlist-item-entity.js'

import { HttpProblem } from '../http/http-problem.js'

import { cutPage } from './pagination.js'
import { type Page } from './page.interface.js'
import { type PageRequest } from './page-request.interface.js'

import { type WatchlistItemRecord } from './watchlist-item-record.interface.js'

function toRecord(row: WatchlistItemEntity): WatchlistItemRecord {
  return {
    id: row.id,
    symbolId: row.symbolId,
    source: row.source === 'bybit' ? 'bybit' : 'yahoo',
    createdAt: row.createdAt,
  }
}

@injectable()
export class WatchlistService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  async list(userId: number, page: PageRequest): Promise<Page<WatchlistItemRecord>> {
    const where: FindOptionsWhere<WatchlistItemEntity> = { userId }
    if (page.cursor !== undefined) {
      where.id = MoreThan(page.cursor)
    }
    const rows = await this._items().find({
      where,
      order: { id: 'ASC' },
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
        new HttpProblem(409, 'Already Watched', 'This symbol is already on the watchlist.'),
      )
    }
    const row = await items.save({
      userId,
      symbolId: ref.symbolId,
      source: ref.source,
      createdAt: epochSecondsNow(),
    })
    if (!row) {
      return err(new HttpProblem(500, 'Watchlist Not Saved', 'The entry could not be added.'))
    }
    return ok(toRecord(row))
  }

  async remove(userId: number, itemId: number): Promise<Result<void, HttpProblem>> {
    const deleted = await this._items().delete({ id: itemId, userId })
    if (!deleted.affected) {
      return err(
        new HttpProblem(
          404,
          'Watchlist Entry Not Found',
          'No watchlist entry with this id exists.',
        ),
      )
    }
    return ok(undefined)
  }

  private _items(): Repository<WatchlistItemEntity> {
    return this._db.getRepository(WatchlistItemEntity)
  }
}
