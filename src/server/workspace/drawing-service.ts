// Manual drawings, persisted per layout, per user.
// The state column holds JSON validated against the shared drawing contract
// before it is written; reads narrow it back through the same contract, so a
// corrupt row is treated as an empty set and can never reach the client as
// trusted drawings.
// Ids are numeric inside the server; the HTTP boundary renders them as
// opaque strings on the wire (see shared/api-types).

import { err, ok, type Result } from "super-result"
import type { Repository } from "typeorm"

import { parseDrawingSet, type Drawing, type DrawingSet } from "../../shared/drawing.js"
import { epochSecondsNow, type Database } from "../db/client.js"
import { DrawingEntity, LayoutEntity } from "../db/entities.js"
import { HttpProblem } from "../errors.js"

/** The drawings of one layout as the service returns them (wire view: DrawingsResponse). */
export interface DrawingsRecord {
  readonly layoutId: number
  readonly drawings: readonly Drawing[]
}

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

export class DrawingService {
  private readonly _db: Database

  constructor(db: Database) {
    this._db = db
  }

  /** The drawings stored for the layout, or an empty set when none exist yet. */
  async get(userId: number, layoutId: number): Promise<Result<DrawingsRecord, HttpProblem>> {
    const owned = await this._findOwnedLayout(userId, layoutId)
    if (!owned) {
      return err(new HttpProblem(404, "Layout Not Found", "No layout with this id exists."))
    }
    const row = await this._findByLayout(layoutId)
    if (!row) {
      return ok(toRecord(layoutId, { drawings: [] }))
    }
    return ok(toRecord(layoutId, decodeSet(row)))
  }

  /** Replace the layout's drawings in full, creating the row on first save. */
  async replace(
    userId: number,
    layoutId: number,
    set: DrawingSet,
  ): Promise<Result<DrawingsRecord, HttpProblem>> {
    const owned = await this._findOwnedLayout(userId, layoutId)
    if (!owned) {
      return err(new HttpProblem(404, "Layout Not Found", "No layout with this id exists."))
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
