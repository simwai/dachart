import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'

import { LessThan, Not, type FindOptionsWhere, type Repository } from 'typeorm'

import { parseLayoutState } from '@dachart/shared/layout.js'
import { type LayoutState } from '@dachart/shared/layout-state.interface.js'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'

import { LayoutEntity } from '../db/layout-entity.js'

import { LayoutShareEntity } from '../db/layout-share-entity.js'

import { ShareSnapshotEntity } from '../db/share-snapshot-entity.js'

import { HttpProblem } from '../http/http-problem.js'

import { cutPage } from './pagination.js'
import { type Page } from './page.interface.js'
import { type PageRequest } from './page-request.interface.js'

import { type LayoutRecord } from './layout-record.interface.js'

const MAX_NAME_LENGTH = 60

function decodeState(row: LayoutEntity): LayoutState | undefined {
  try {
    return parseLayoutState(JSON.parse(row.state) as unknown)
  } catch {
    return undefined
  }
}

function toRecord(row: LayoutEntity, state: LayoutState): LayoutRecord {
  return {
    id: row.id,
    name: row.name,
    state,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function validateName(name: string): HttpProblem | undefined {
  if (name.trim().length === 0 || name.length > MAX_NAME_LENGTH) {
    return new HttpProblem(
      400,
      'Invalid Layout Name',
      `The layout name must be 1 to ${MAX_NAME_LENGTH} characters.`,
    )
  }
  return undefined
}

@injectable()
export class LayoutService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  /**
   * One page of the user's layouts, newest first. The order is by id
   * (descending) so cursor pages are stable; rows whose stored state no
   * longer decodes are skipped, but the cursor still advances past them
   * (it is cut from the fetched rows, before filtering).
   */
  async list(userId: number, page: PageRequest): Promise<Page<LayoutRecord>> {
    const where: FindOptionsWhere<LayoutEntity> = { userId }
    if (page.cursor !== undefined) {
      where.id = LessThan(page.cursor)
    }
    const rows = await this._layouts().find({
      where,
      order: { id: 'DESC' },
      take: page.limit + 1,
    })
    const cut = cutPage(rows, page.limit)
    const items: LayoutRecord[] = []
    for (const row of cut.items) {
      const state = decodeState(row)
      if (state) {
        items.push(toRecord(row, state))
      }
    }
    return { items, nextCursor: cut.nextCursor }
  }

  async get(userId: number, layoutId: number): Promise<Result<LayoutRecord, HttpProblem>> {
    const existing = await this._findOwned(userId, layoutId)
    if (!existing) {
      return err(new HttpProblem(404, 'Layout Not Found', 'No layout with this id exists.'))
    }
    const state = decodeState(existing)
    if (!state) {
      return err(
        new HttpProblem(
          500,
          'Layout Unreadable',
          'The stored layout state does not match the layout contract.',
        ),
      )
    }
    return ok(toRecord(existing, state))
  }

  async create(
    userId: number,
    name: string,
    state: LayoutState,
  ): Promise<Result<LayoutRecord, HttpProblem>> {
    const invalid = validateName(name)
    if (invalid) {
      return err(invalid)
    }
    const clash = await this._findByName(userId, name)
    if (clash) {
      return err(
        new HttpProblem(409, 'Layout Name Taken', 'A layout with this name already exists.'),
      )
    }
    const now = epochSecondsNow()
    const row = await this._layouts().save({
      userId,
      name,
      state: JSON.stringify(state),
      createdAt: now,
      updatedAt: now,
    })
    if (!row) {
      return err(new HttpProblem(500, 'Layout Not Saved', 'The layout could not be created.'))
    }
    return ok(toRecord(row, state))
  }

  async update(
    userId: number,
    layoutId: number,
    name: string,
    state: LayoutState,
  ): Promise<Result<LayoutRecord, HttpProblem>> {
    const invalid = validateName(name)
    if (invalid) {
      return err(invalid)
    }
    const existing = await this._findOwned(userId, layoutId)
    if (!existing) {
      return err(new HttpProblem(404, 'Layout Not Found', 'No layout with this id exists.'))
    }
    const clash = await this._layouts().findOne({
      where: { userId, name, id: Not(layoutId) },
      select: { id: true },
    })
    if (clash) {
      return err(
        new HttpProblem(409, 'Layout Name Taken', 'A layout with this name already exists.'),
      )
    }
    const now = epochSecondsNow()
    const row = await this._layouts().save({
      ...existing,
      name,
      state: JSON.stringify(state),
      updatedAt: now,
    })
    if (!row) {
      return err(new HttpProblem(404, 'Layout Not Found', 'No layout with this id exists.'))
    }
    return ok(toRecord(row, state))
  }

  async remove(userId: number, layoutId: number): Promise<Result<void, HttpProblem>> {
    const owned = await this._findOwned(userId, layoutId)
    if (!owned) {
      return err(new HttpProblem(404, 'Layout Not Found', 'No layout with this id exists.'))
    }
    // Share links and the published snapshot belong to the layout and
    // die with it: a link whose layout is gone can never resolve, so
    // the rows are removed first instead of blocking the delete on
    // their foreign keys.
    await this._db.getRepository(ShareSnapshotEntity).delete({ layoutId })
    await this._db.getRepository(LayoutShareEntity).delete({ layoutId })
    const deleted = await this._layouts().delete({ id: layoutId, userId })
    if (!deleted.affected) {
      return err(new HttpProblem(404, 'Layout Not Found', 'No layout with this id exists.'))
    }
    return ok(undefined)
  }

  private async _findByName(userId: number, name: string): Promise<LayoutEntity | undefined> {
    const row = await this._layouts().findOne({ where: { userId, name } })
    return row ?? undefined
  }

  private async _findOwned(userId: number, layoutId: number): Promise<LayoutEntity | undefined> {
    const row = await this._layouts().findOne({ where: { id: layoutId, userId } })
    return row ?? undefined
  }

  private _layouts(): Repository<LayoutEntity> {
    return this._db.getRepository(LayoutEntity)
  }
}
