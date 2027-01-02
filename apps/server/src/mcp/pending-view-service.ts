import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'
import { IsNull, type Repository } from 'typeorm'

import type { OpenChartRequest } from '@dachart/shared/results.js'
import { type PendingViewView } from '@dachart/shared/pending-view-view.interface.js'
import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'
import { PendingViewEntity } from '../db/pending-view-entity.js'
import { HttpProblem } from '../http/http-problem.js'

// An open-chart intent is a queue of one: only the newest unconsumed
// intent matters, because opening a chart is about where the user should
// look now, not a history of where an agent once wanted them to look.
@injectable()
export class PendingViewService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  async set(
    userId: number,
    request: OpenChartRequest,
  ): Promise<Result<PendingViewView, HttpProblem>> {
    const row = await this._views().save({
      userId,
      symbolId: request.symbolId,
      source: request.source,
      timeframe: request.timeframe,
      createdAt: epochSecondsNow(),
      consumedAt: null,
    })
    if (!row) {
      return err(new HttpProblem(500, 'View Not Saved', 'The chart intent could not be stored.'))
    }
    return ok(toView(row))
  }

  async latest(userId: number): Promise<PendingViewView | undefined> {
    const row = await this._views().findOne({
      where: { userId, consumedAt: IsNull() },
      order: { id: 'DESC' },
    })
    return row ? toView(row) : undefined
  }

  async consume(userId: number, viewId: number): Promise<Result<void, HttpProblem>> {
    const row = await this._views().findOne({ where: { id: viewId, userId } })
    if (!row) {
      return err(new HttpProblem(404, 'View Not Found', 'No pending view with this id exists.'))
    }
    if (row.consumedAt === null) {
      row.consumedAt = epochSecondsNow()
      await this._views().save(row)
    }
    return ok(undefined)
  }

  private _views(): Repository<PendingViewEntity> {
    return this._db.getRepository(PendingViewEntity)
  }
}

function toView(row: PendingViewEntity): PendingViewView {
  return {
    id: String(row.id),
    symbolId: row.symbolId,
    source: row.source === 'yahoo' ? 'yahoo' : 'bybit',
    timeframe: row.timeframe,
    createdAt: row.createdAt,
  }
}
