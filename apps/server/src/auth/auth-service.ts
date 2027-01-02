import { inject, injectable } from 'tsyringe'
import { ADMIN_EMAILS, DATABASE, JWT_SECRET } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'

import type { Repository } from 'typeorm'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'

import { RefreshSessionEntity } from '../db/refresh-session-entity.js'

import { UserEntity } from '../db/user-entity.js'

import { HttpProblem } from '../http/http-problem.js'

import { hashPassword, verifyPassword } from './password.js'

import {
  generateRefreshToken,
  hashRefreshToken,
  REFRESH_TOKEN_TTL_SECONDS,
} from './refresh-token.js'

import { ACCESS_TOKEN_TTL_SECONDS, issueAccessToken } from './token.js'

import { type UserRecord } from './user-record.interface.js'

import { type SessionRecord } from './session-record.interface.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const MAX_EMAIL_LENGTH = 254

const MIN_PASSWORD_LENGTH = 10

const MAX_PASSWORD_LENGTH = 200

export function validatePassword(password: string): HttpProblem | undefined {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return new HttpProblem(
      400,
      'Invalid Password',
      `The password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
    )
  }
  return undefined
}

export function validateEmail(email: string): HttpProblem | undefined {
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
    return new HttpProblem(400, 'Invalid Email', 'The email address is not well-formed.')
  }
  return undefined
}

function validateCredentials(email: string, password: string): HttpProblem | undefined {
  return validateEmail(email) ?? validatePassword(password)
}

function invalidRefreshProblem(): HttpProblem {
  return new HttpProblem(401, 'Invalid Refresh Token', 'The refresh session is not valid.')
}

@injectable()
export class AuthService {
  private readonly _db: Database
  private readonly _jwtSecret: string
  private readonly _adminEmails: ReadonlySet<string>

  constructor(
    @inject(DATABASE) db: Database,
    @inject(JWT_SECRET) jwtSecret: string,
    @inject(ADMIN_EMAILS) adminEmails: readonly string[] = [],
  ) {
    this._db = db
    this._jwtSecret = jwtSecret
    this._adminEmails = new Set(adminEmails.map((email) => email.toLowerCase()))
  }

  isAdminEmail(email: string): boolean {
    return this._adminEmails.has(email.toLowerCase())
  }

  private _toUserRecord(row: {
    id: number
    email: string
    communityBestOptOut?: number
  }): UserRecord {
    return {
      id: row.id,
      email: row.email,
      isAdmin: this.isAdminEmail(row.email),
      communityBestOptOut: row.communityBestOptOut === 1,
    }
  }

  async register(email: string, password: string): Promise<Result<SessionRecord, HttpProblem>> {
    const invalid = validateCredentials(email, password)
    if (invalid) {
      return err(invalid)
    }
    const users = this._users()
    const existing = await users.findOne({ where: { email }, select: { id: true } })
    if (existing) {
      return err(
        new HttpProblem(409, 'Email Already Registered', 'An account with this email exists.'),
      )
    }
    const passwordHash = await hashPassword(password)
    const now = epochSecondsNow()
    const row = await users.save({ email, passwordHash, createdAt: now, updatedAt: now })
    if (!row) {
      return err(new HttpProblem(500, 'Registration Failed', 'The account could not be created.'))
    }
    return ok((await this._createSession(row)).record)
  }

  async login(email: string, password: string): Promise<Result<SessionRecord, HttpProblem>> {
    const invalid = validateCredentials(email, password)
    if (invalid) {
      return err(invalid)
    }
    const row = await this._users().findOne({
      where: { email },
      select: { id: true, email: true, passwordHash: true },
    })
    // One message for unknown email and wrong password: no account oracle.
    if (!row || !(await verifyPassword(row.passwordHash, password))) {
      return err(new HttpProblem(401, 'Invalid Credentials', 'Email or password is incorrect.'))
    }
    return ok((await this._createSession(row)).record)
  }

  async refreshSession(refreshToken: string): Promise<Result<SessionRecord, HttpProblem>> {
    const sessions = this._sessions()
    const row = await sessions.findOne({ where: { tokenHash: hashRefreshToken(refreshToken) } })
    if (!row) {
      return err(invalidRefreshProblem())
    }
    if (row.revokedAt !== null) {
      // A rotated-out token presented again means the chain leaked: the
      // legitimate client holds only the newest token, so whoever sent
      // this one must not keep the successors either.
      if (row.replacedById !== null) {
        await this._revokeChain(row.replacedById)
      }
      return err(invalidRefreshProblem())
    }
    if (Number(row.expiresAt) <= Math.floor(Date.now() / 1000)) {
      return err(invalidRefreshProblem())
    }
    const user = await this._users().findOne({
      where: { id: row.userId },
      select: { id: true, email: true },
    })
    if (!user) {
      return err(invalidRefreshProblem())
    }
    const successor = await this._createSession(user)
    const now = epochSecondsNow()
    row.revokedAt = now
    row.replacedById = successor.sessionId
    row.updatedAt = now
    await sessions.save(row)
    return ok(successor.record)
  }

  /**
   * Ends every live session of one account. A password reset calls
   * this: whoever held the old password must not keep a session the
   * reset was meant to cut off.
   */
  async revokeAllSessions(userId: number): Promise<void> {
    const sessions = this._sessions()
    const rows = await sessions.find({ where: { userId } })
    const now = epochSecondsNow()
    for (const row of rows) {
      if (row.revokedAt === null) {
        row.revokedAt = now
        row.updatedAt = now
        await sessions.save(row)
      }
    }
  }

  async revokeSession(refreshToken: string): Promise<void> {
    const sessions = this._sessions()
    const row = await sessions.findOne({ where: { tokenHash: hashRefreshToken(refreshToken) } })
    if (row?.revokedAt !== null) {
      return
    }
    const now = epochSecondsNow()
    row.revokedAt = now
    row.updatedAt = now
    await sessions.save(row)
  }

  async me(userId: number): Promise<Result<UserRecord, HttpProblem>> {
    const row = await this._users().findOne({
      where: { id: userId },
      select: { id: true, email: true, communityBestOptOut: true },
    })
    if (!row) {
      return err(new HttpProblem(401, 'Unknown User', "The token's account no longer exists."))
    }
    return ok(this._toUserRecord(row))
  }

  /**
   * Set the Community Best opt-out flag and return the fresh record.
   * Withdrawing the titles the account currently holds is the
   * caller's next step (the controller calls
   * CommunityBestService.withdrawForUser when the flag turns on):
   * this service owns the flag, not the champion tables.
   */
  async setCommunityBestOptOut(
    userId: number,
    optOut: boolean,
  ): Promise<Result<UserRecord, HttpProblem>> {
    const users = this._users()
    const row = await users.findOne({
      where: { id: userId },
      select: { id: true, email: true, communityBestOptOut: true },
    })
    if (!row) {
      return err(new HttpProblem(401, 'Unknown User', "The token's account no longer exists."))
    }
    row.communityBestOptOut = optOut ? 1 : 0
    row.updatedAt = epochSecondsNow()
    await users.save(row)
    return ok(this._toUserRecord(row))
  }

  private async _createSession(row: {
    id: number
    email: string
  }): Promise<{ record: SessionRecord; sessionId: number }> {
    const refreshToken = generateRefreshToken()
    const nowSeconds = Math.floor(Date.now() / 1000)
    const now = String(nowSeconds)
    const session = await this._sessions().save({
      userId: row.id,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: String(nowSeconds + REFRESH_TOKEN_TTL_SECONDS),
      revokedAt: null,
      replacedById: null,
      createdAt: now,
      updatedAt: now,
    })
    const accessToken = await issueAccessToken(this._jwtSecret, row.id)
    return {
      record: {
        auth: {
          accessToken,
          tokenType: 'Bearer',
          expiresIn: ACCESS_TOKEN_TTL_SECONDS,
          user: this._toUserRecord(row),
        },
        refreshToken,
      },
      sessionId: session.id,
    }
  }

  private async _revokeChain(firstSuccessorId: number): Promise<void> {
    const sessions = this._sessions()
    const now = epochSecondsNow()
    let nextId: number | null = firstSuccessorId
    while (nextId !== null) {
      // The chain is linear by construction; the loop only guards against
      // a corrupted link repeating forever.
      const successor: RefreshSessionEntity | null = await sessions.findOne({
        where: { id: nextId },
      })
      if (!successor) {
        return
      }
      const following: number | null = successor.replacedById
      if (successor.revokedAt === null) {
        successor.revokedAt = now
        successor.updatedAt = now
        await sessions.save(successor)
      }
      nextId = following === nextId ? null : following
    }
  }

  private _users(): Repository<UserEntity> {
    return this._db.getRepository(UserEntity)
  }

  private _sessions(): Repository<RefreshSessionEntity> {
    return this._db.getRepository(RefreshSessionEntity)
  }
}
