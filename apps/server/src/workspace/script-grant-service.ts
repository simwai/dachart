import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'
import { IsNull, type Repository } from 'typeorm'

import type { ScriptAccessLevel, ScriptGrantLevel } from '@dachart/shared/share.js'
import { type ScriptGrantView } from '@dachart/shared/script-grant-view.interface.js'
import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'
import { ScriptEntity } from '../db/script-entity.js'
import { ScriptGrantEntity } from '../db/script-grant-entity.js'
import { UserEntity } from '../db/user-entity.js'
import { HttpProblem } from '../http/http-problem.js'

function toView(row: ScriptGrantEntity, granteeEmail: string): ScriptGrantView {
  return {
    id: String(row.id),
    scriptId: String(row.scriptId),
    granteeUserId: String(row.granteeUserId),
    granteeEmail,
    level: row.level === 'source' ? 'source' : 'usage',
    createdAt: row.createdAt,
    revokedAt: row.revokedAt,
  }
}

/**
 * The grant ledger behind script access. Enforcement lives in
 * accessLevel: every surface that would hand a script to an account
 * asks it first, and the share path never asks at all — an anonymous
 * visitor holds no account, so no grant can ever apply to one.
 */
@injectable()
export class ScriptGrantService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  async grant(
    ownerId: number,
    scriptId: number,
    granteeEmail: string,
    level: ScriptGrantLevel,
  ): Promise<Result<ScriptGrantView, HttpProblem>> {
    const script = await this._ownedScript(ownerId, scriptId)
    if (!script) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this id exists.'))
    }
    const grantee = await this._db
      .getRepository(UserEntity)
      .findOne({ where: { email: granteeEmail } })
    if (!grantee) {
      return err(
        new HttpProblem(404, 'User Not Found', 'No account with this email address exists.'),
      )
    }
    if (grantee.id === ownerId) {
      return err(new HttpProblem(400, 'Invalid Grantee', 'The owner already holds full access.'))
    }
    const existing = await this._grants().findOne({
      where: { scriptId, granteeUserId: grantee.id, revokedAt: IsNull() },
    })
    const now = epochSecondsNow()
    if (existing) {
      // Re-granting an account that already holds a grant adjusts its
      // level instead of stacking a second row the checks would have
      // to arbitrate between.
      const saved = await this._grants().save({ ...existing, level })
      if (!saved) {
        return err(new HttpProblem(500, 'Grant Not Saved', 'The grant could not be saved.'))
      }
      return ok(toView(saved, grantee.email))
    }
    const row = await this._grants().save({
      scriptId,
      ownerUserId: ownerId,
      granteeUserId: grantee.id,
      level,
      createdAt: now,
      revokedAt: null,
    })
    if (!row) {
      return err(new HttpProblem(500, 'Grant Not Saved', 'The grant could not be saved.'))
    }
    return ok(toView(row, grantee.email))
  }

  async list(ownerId: number, scriptId: number): Promise<Result<ScriptGrantView[], HttpProblem>> {
    const script = await this._ownedScript(ownerId, scriptId)
    if (!script) {
      return err(new HttpProblem(404, 'Script Not Found', 'No script with this id exists.'))
    }
    const rows = await this._grants().find({ where: { scriptId }, order: { id: 'DESC' } })
    const views: ScriptGrantView[] = []
    for (const row of rows) {
      const grantee = await this._db
        .getRepository(UserEntity)
        .findOne({ where: { id: row.granteeUserId } })
      views.push(toView(row, grantee?.email ?? ''))
    }
    return ok(views)
  }

  async revoke(
    ownerId: number,
    scriptId: number,
    grantId: number,
  ): Promise<Result<ScriptGrantView, HttpProblem>> {
    const row = await this._grants().findOne({
      where: { id: grantId, scriptId, ownerUserId: ownerId },
    })
    if (!row) {
      return err(new HttpProblem(404, 'Grant Not Found', 'No grant with this id exists.'))
    }
    if (row.revokedAt !== null) {
      const grantee = await this._db
        .getRepository(UserEntity)
        .findOne({ where: { id: row.granteeUserId } })
      return ok(toView(row, grantee?.email ?? ''))
    }
    const saved = await this._grants().save({ ...row, revokedAt: epochSecondsNow() })
    if (!saved) {
      return err(new HttpProblem(500, 'Grant Not Saved', 'The grant could not be revoked.'))
    }
    const grantee = await this._db
      .getRepository(UserEntity)
      .findOne({ where: { id: row.granteeUserId } })
    return ok(toView(saved, grantee?.email ?? ''))
  }

  /**
   * What an account may do with a script: the owner reads source, a
   * grantee holds exactly the granted level, everyone else nothing.
   * A revoked grant counts for nothing from the moment it is revoked.
   */
  async accessLevel(scriptId: number, userId: number): Promise<ScriptAccessLevel> {
    const script = await this._db.getRepository(ScriptEntity).findOne({ where: { id: scriptId } })
    if (!script) {
      return 'none'
    }
    if (script.userId === userId) {
      return 'source'
    }
    const grant = await this._grants().findOne({
      where: { scriptId, granteeUserId: userId, revokedAt: IsNull() },
    })
    if (!grant) {
      return 'none'
    }
    return grant.level === 'source' ? 'source' : 'usage'
  }

  private async _ownedScript(ownerId: number, scriptId: number): Promise<ScriptEntity | undefined> {
    const row = await this._db
      .getRepository(ScriptEntity)
      .findOne({ where: { id: scriptId, userId: ownerId } })
    return row ?? undefined
  }

  private _grants(): Repository<ScriptGrantEntity> {
    return this._db.getRepository(ScriptGrantEntity)
  }
}
