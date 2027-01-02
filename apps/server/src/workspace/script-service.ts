// The source is stored verbatim: syntax and runtime validation is the Pine
// engine's job, surfaced in the editor, not this service's.
import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'
import { scriptKindOf } from '@dachart/shared/script-kind.js'
import { type ScriptKind } from '@dachart/shared/script-kind.type.js'

import { In, LessThan, Not, type FindOptionsWhere, type Repository } from 'typeorm'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'

import { ScriptAlertEntity } from '../db/script-alert-entity.js'

import { ScriptAlertTriggerEntity } from '../db/script-alert-trigger-entity.js'

import { ScriptEntity } from '../db/script-entity.js'

import { ScriptGrantEntity } from '../db/script-grant-entity.js'

import { HttpProblem } from '../http/http-problem.js'

import { cutPage } from './pagination.js'
import { type Page } from './page.interface.js'
import { type PageRequest } from './page-request.interface.js'

import { type ScriptRecord } from './script-record.interface.js'

const MAX_NAME_LENGTH = 60

/** Corpus scripts run to ~200 KB; the cap leaves generous headroom. */
export const MAX_SCRIPT_SOURCE_LENGTH = 1_000_000

// The stored kind is written from the source's declaration on every
// save; rows saved before the column existed carry none, so the read
// falls back to the same derivation instead of a data migration.
function kindOf(row: ScriptEntity): ScriptKind | undefined {
  if (row.kind === 'indicator' || row.kind === 'strategy') {
    return row.kind
  }
  return scriptKindOf(row.source)
}

function toRecord(row: ScriptEntity): ScriptRecord {
  return {
    id: row.id,
    name: row.name,
    kind: kindOf(row),
    source: row.source,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function validate(name: string, source: string): HttpProblem | undefined {
  if (name.trim().length === 0 || name.length > MAX_NAME_LENGTH) {
    return new HttpProblem(
      400,
      'Invalid Script Name',
      `The script name must be 1 to ${MAX_NAME_LENGTH} characters.`,
    )
  }
  if (source.length === 0 || source.length > MAX_SCRIPT_SOURCE_LENGTH) {
    return new HttpProblem(
      400,
      'Invalid Script Source',
      `The script source must be 1 to ${MAX_SCRIPT_SOURCE_LENGTH} characters.`,
    )
  }
  return undefined
}

@injectable()
export class ScriptService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  async list(userId: number, page: PageRequest): Promise<Page<ScriptRecord>> {
    const where: FindOptionsWhere<ScriptEntity> = { userId }
    if (page.cursor !== undefined) {
      where.id = LessThan(page.cursor)
    }
    const rows = await this._scripts().find({
      where,
      order: { id: 'DESC' },
      take: page.limit + 1,
    })
    const cut = cutPage(rows, page.limit)
    return { items: cut.items.map(toRecord), nextCursor: cut.nextCursor }
  }

  async getById(userId: number, scriptId: number): Promise<Result<ScriptRecord, HttpProblem>> {
    const existing = await this._findOwned(userId, scriptId)
    if (!existing) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this id exists.'))
    }
    return ok(toRecord(existing))
  }

  async findByName(userId: number, name: string): Promise<Result<ScriptRecord, HttpProblem>> {
    const existing = await this._findByName(userId, name)
    if (!existing) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this name exists.'))
    }
    return ok(toRecord(existing))
  }

  async create(
    userId: number,
    name: string,
    source: string,
  ): Promise<Result<ScriptRecord, HttpProblem>> {
    const invalid = validate(name, source)
    if (invalid) {
      return err(invalid)
    }
    const clash = await this._findByName(userId, name)
    if (clash) {
      return err(
        new HttpProblem(409, 'Script Name Taken', 'A script with this name already exists.'),
      )
    }
    const now = epochSecondsNow()
    const row = await this._scripts().save({
      userId,
      name,
      kind: scriptKindOf(source) ?? null,
      source,
      createdAt: now,
      updatedAt: now,
    })
    if (!row) {
      return err(new HttpProblem(500, 'Script Not Saved', 'The script could not be created.'))
    }
    return ok(toRecord(row))
  }

  async update(
    userId: number,
    scriptId: number,
    name: string,
    source: string,
  ): Promise<Result<ScriptRecord, HttpProblem>> {
    const invalid = validate(name, source)
    if (invalid) {
      return err(invalid)
    }
    const existing = await this._findOwned(userId, scriptId)
    if (!existing) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this id exists.'))
    }
    const clash = await this._scripts().findOne({
      where: { userId, name, id: Not(scriptId) },
      select: { id: true },
    })
    if (clash) {
      return err(
        new HttpProblem(409, 'Script Name Taken', 'A script with this name already exists.'),
      )
    }
    const now = epochSecondsNow()
    const row = await this._scripts().save({
      ...existing,
      name,
      kind: scriptKindOf(source) ?? null,
      source,
      updatedAt: now,
    })
    if (!row) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this id exists.'))
    }
    return ok(toRecord(row))
  }

  async remove(userId: number, scriptId: number): Promise<Result<void, HttpProblem>> {
    const owned = await this._findOwned(userId, scriptId)
    if (!owned) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this id exists.'))
    }
    // Grants and script alerts on the script die with it, for the same
    // reason share rows die with a layout: access to a deleted script
    // is moot, and the rows must not block the delete on their foreign
    // keys. The alerts' trigger rows go first, ahead of the alerts.
    const alertIds = await this._db
      .getRepository(ScriptAlertEntity)
      .find({ where: { scriptId }, select: { id: true } })
    if (alertIds.length > 0) {
      await this._db
        .getRepository(ScriptAlertTriggerEntity)
        .delete({ scriptAlertId: In(alertIds.map((alert) => alert.id)) })
    }
    await this._db.getRepository(ScriptAlertEntity).delete({ scriptId })
    await this._db.getRepository(ScriptGrantEntity).delete({ scriptId })
    const deleted = await this._scripts().delete({ id: scriptId, userId })
    if (!deleted.affected) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this id exists.'))
    }
    return ok(undefined)
  }

  private async _findByName(userId: number, name: string): Promise<ScriptEntity | undefined> {
    const row = await this._scripts().findOne({ where: { userId, name } })
    return row ?? undefined
  }

  private async _findOwned(userId: number, scriptId: number): Promise<ScriptEntity | undefined> {
    const row = await this._scripts().findOne({ where: { id: scriptId, userId } })
    return row ?? undefined
  }

  private _scripts(): Repository<ScriptEntity> {
    return this._db.getRepository(ScriptEntity)
  }
}
