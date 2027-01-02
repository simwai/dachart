import { inject, injectable } from 'tsyringe'
import { DATABASE, MAILER } from '../composition-tokens.js'
import { err, ok, type Result } from 'super-result'
import { IsNull, type Repository } from 'typeorm'

import { epochSecondsNow } from '../db/client.js'
import { type Database } from '../db/database.type.js'
import { PasswordResetTokenEntity } from '../db/password-reset-token-entity.js'
import { UserEntity } from '../db/user-entity.js'
import { HttpProblem } from '../http/http-problem.js'
import { logger } from '../logger.js'
import type { Mailer } from '../mail/mailer.interface.js'
import { generateSecretToken, hashSecretToken } from '../secret-token.js'
import { FixedWindowRateLimiter } from '../http/rate-limit.js'
import { AuthService, validatePassword } from './auth-service.js'
import { hashPassword } from './password.js'

// One hour is long enough to notice the mail and short enough that a
// link rotting in an inbox is not a standing credential.
export const PASSWORD_RESET_TTL_SECONDS = 60 * 60

const MAX_REQUESTS_PER_EMAIL_PER_HOUR = 3
const RESET_TOKEN_PREFIX = 'dcr_'

function invalidResetProblem(): HttpProblem {
  // One message for unknown, used and expired tokens alike: the confirm
  // endpoint must not become an oracle for which links ever existed.
  return new HttpProblem(
    400,
    'Invalid Reset Link',
    'This reset link is invalid or has expired. Request a new one.',
  )
}

@injectable()
export class PasswordResetService {
  private readonly _db: Database
  private readonly _authService: AuthService
  private readonly _mailer: Mailer
  private readonly _emailLimiter = new FixedWindowRateLimiter(MAX_REQUESTS_PER_EMAIL_PER_HOUR, 3600)

  constructor(
    @inject(DATABASE) db: Database,
    @inject(AuthService) authService: AuthService,
    @inject(MAILER) mailer: Mailer,
  ) {
    this._db = db
    this._authService = authService
    this._mailer = mailer
  }

  /**
   * Starts a reset when the email belongs to an account and stays
   * silent when it does not -- the caller answers identically either
   * way, so this method deliberately returns nothing. A failed mail
   * delivery is logged, never surfaced: surfacing it would reveal that
   * the account exists.
   */
  async requestReset(email: string, baseUrl: string | undefined): Promise<void> {
    const nowSeconds = Math.floor(Date.now() / 1000)
    if (!this._emailLimiter.allow(email.toLowerCase(), nowSeconds)) {
      return
    }
    const user = await this._users().findOne({
      where: { email },
      select: { id: true, email: true },
    })
    if (!user) {
      return
    }
    const tokens = this._tokens()
    // A fresh request retires every earlier unused link: only the
    // newest mail in the inbox can reset the password.
    const outstanding = await tokens.find({ where: { userId: user.id, usedAt: IsNull() } })
    const now = epochSecondsNow()
    for (const row of outstanding) {
      row.usedAt = now
      await tokens.save(row)
    }
    const token = generateSecretToken(RESET_TOKEN_PREFIX)
    await tokens.save({
      userId: user.id,
      tokenHash: hashSecretToken(token),
      expiresAt: String(nowSeconds + PASSWORD_RESET_TTL_SECONDS),
      usedAt: null,
      createdAt: now,
    })
    const link = `${baseUrl ?? ''}/reset-password?token=${token}`
    const sent = await this._mailer.send({
      to: user.email,
      subject: 'Reset your DaChart password',
      text:
        `Someone asked to reset the password for this DaChart account.\n\n` +
        `Open this link within one hour to choose a new password:\n${link}\n\n` +
        `If this was not you, ignore this mail -- your password stays unchanged.`,
    })
    if (!sent.ok) {
      logger.error(`dachart password reset mail failed for user ${user.id}: ${sent.error.message}`)
    }
  }

  async confirmReset(token: string, newPassword: string): Promise<Result<void, HttpProblem>> {
    const tokens = this._tokens()
    const row = await tokens.findOne({ where: { tokenHash: hashSecretToken(token) } })
    if (!row || row.usedAt !== null) {
      return err(invalidResetProblem())
    }
    if (Number(row.expiresAt) <= Math.floor(Date.now() / 1000)) {
      return err(invalidResetProblem())
    }
    const invalidPassword = validatePassword(newPassword)
    if (invalidPassword) {
      return err(invalidPassword)
    }
    const users = this._users()
    const user = await users.findOne({ where: { id: row.userId } })
    if (!user) {
      return err(invalidResetProblem())
    }
    const now = epochSecondsNow()
    user.passwordHash = await hashPassword(newPassword)
    user.updatedAt = now
    await users.save(user)
    row.usedAt = now
    await tokens.save(row)
    await this._authService.revokeAllSessions(row.userId)
    return ok(undefined)
  }

  private _users(): Repository<UserEntity> {
    return this._db.getRepository(UserEntity)
  }

  private _tokens(): Repository<PasswordResetTokenEntity> {
    return this._db.getRepository(PasswordResetTokenEntity)
  }
}
