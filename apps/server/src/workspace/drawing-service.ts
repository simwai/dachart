import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'

import type { Repository } from 'typeorm'

import { parseDrawingSet } from '@dachart/shared/drawing.js'
import { type DrawingSet } from '@dachart/shared/drawing-set.interface.js'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'

import { DrawingEntity } from '../db/drawing-entity.js'

import { LayoutEntity } from '../db/layout-entity.js'

import { HttpProblem } from '../http/http-problem.js'

import { type DrawingsRecord } from './drawings-record.interface.js'

function decodeSet(row: DrawingEntity): DrawingSet {
  try {
    return parseDrawingSet(JSON.parse(row.state) as unknown) ?? { drawings: [] }
  } catch {
    return { drawings: [] }
  }
}

function toRecord(layoutId: number, set: DrawingSet): DrawingsRecord {
  return { layoutId, drawings: set.drawings }
}

@injectable()
export class DrawingService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  async get(userId: number, layoutId: number): Promise<Result<DrawingsRecord, HttpProblem>> {
    const owned = await this._findOwnedLayout(userId, layoutId)
    if (!owned) {
      return err(new HttpProblem(404, 'Layout Not Found', 'No layout with this id exists.'))
    }
    const row = await this._findByLayout(layoutId)
    if (!row) {
      return ok(toRecord(layoutId, { drawings: [] }))
    }
    return ok(toRecord(layoutId, decodeSet(row)))
  }

  async replace(
    userId: number,
    layoutId: number,
    set: DrawingSet,
  ): Promise<Result<DrawingsRecord, HttpProblem>> {
    const owned = await this._findOwnedLayout(userId, layoutId)
    if (!owned) {
      return err(new HttpProblem(404, 'Layout Not Found', 'No layout with this id exists.'))
    }
    const now = epochSecondsNow()
    const existing = await this._findByLayout(layoutId)
    if (existing) {
      await this._drawings().save({ ...existing, state: JSON.stringify(set), updatedAt: now })
    } else {
      await this._drawings().save({
        userId,
        layoutId,
        state: JSON.stringify(set),
        createdAt: now,
        updatedAt: now,
      })
    }
    return ok(toRecord(layoutId, set))
  }

  private async _findOwnedLayout(
    userId: number,
    layoutId: number,
  ): Promise<LayoutEntity | undefined> {
    const row = await this._db
      .getRepository(LayoutEntity)
      .findOne({ where: { id: layoutId, userId } })
    return row ?? undefined
  }

  private async _findByLayout(layoutId: number): Promise<DrawingEntity | undefined> {
    const row = await this._drawings().findOne({ where: { layoutId } })
    return row ?? undefined
  }

  private _drawings(): Repository<DrawingEntity> {
    return this._db.getRepository(DrawingEntity)
  }
}
