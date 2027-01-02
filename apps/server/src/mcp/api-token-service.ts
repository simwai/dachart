import { inject, injectable } from 'tsyringe'
import { DATABASE } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'
import type { Repository } from 'typeorm'

import { type ApiTokenView } from '@dachart/shared/api-token-view.interface.js'
import { type CreateApiTokenResponse } from '@dachart/shared/create-api-token-response.interface.js'
import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'
import { ApiTokenEntity } from '../db/api-token-entity.js'
import { HttpProblem } from '../http/http-problem.js'
import { generateApiToken, hashApiToken } from './api-token.js'

// A token used seconds ago does not need a fresh timestamp: writing on
// every request would serialise MCP traffic on the database for a field
// that only answers "is this token still in use, roughly".
const LAST_USED_WRITE_INTERVAL_SECONDS = 60

function toView(row: ApiTokenEntity): ApiTokenView {
  return {
    id: String(row.id),
    name: row.name,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
  }
}

@injectable()
export class ApiTokenService {
  private readonly _db: Database

  constructor(@inject(DATABASE) db: Database) {
    this._db = db
  }

  async create(userId: number, name: string): Promise<Result<CreateApiTokenResponse, HttpProblem>> {
    const token = generateApiToken()
    const row = await this._tokens().save({
      userId,
      name,
      tokenHash: hashApiToken(token),
      createdAt: epochSecondsNow(),
      lastUsedAt: null,
      revokedAt: null,
    })
    if (!row) {
      return err(new HttpProblem(500, 'Token Not Saved', 'The API token could not be created.'))
    }
    return ok({ ...toView(row), token })
  }

  async list(userId: number): Promise<readonly ApiTokenView[]> {
    const rows = await this._tokens().find({ where: { userId }, order: { id: 'DESC' } })
    return rows.map(toView)
  }

  async revoke(userId: number, tokenId: number): Promise<Result<void, HttpProblem>> {
    const row = await this._tokens().findOne({ where: { id: tokenId, userId } })
    if (!row) {
      return err(new HttpProblem(404, 'Token Not Found', 'No API token with this id exists.'))
    }
    if (row.revokedAt === null) {
      row.revokedAt = epochSecondsNow()
      await this._tokens().save(row)
    }
    return ok(undefined)
  }

  /** The owning user's id, or undefined when the token is unknown or revoked. */
  async authenticate(token: string): Promise<number | undefined> {
    const row = await this._tokens().findOne({ where: { tokenHash: hashApiToken(token) } })
    if (!row || row.revokedAt !== null) {
      return undefined
    }
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (
      row.lastUsedAt === null ||
      nowSeconds - Number(row.lastUsedAt) >= LAST_USED_WRITE_INTERVAL_SECONDS
    ) {
      row.lastUsedAt = String(nowSeconds)
      await this._tokens().save(row)
    }
    return row.userId
  }

  private _tokens(): Repository<ApiTokenEntity> {
    return this._db.getRepository(ApiTokenEntity)
  }
}
