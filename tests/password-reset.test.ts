// Password reset, exercised at the service layer over an in-memory
// database with a capturing mailer. The security contract under test:
// a request never reveals whether the account exists, a token is
// single-use and expires, a newer request retires older links, and a
// successful reset ends every existing session of the account.

import { beforeAll, describe, expect, it } from 'vitest'
import { ok, type Result } from 'super-result'

import { AuthService } from '../apps/server/src/auth/auth-service.js'
import { PasswordResetService } from '../apps/server/src/auth/password-reset-service.js'
import { createDatabase, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { PasswordResetTokenEntity } from '../apps/server/src/db/password-reset-token-entity.js'
import type { Mailer } from '../apps/server/src/mail/mailer.interface.js'
import { type OutgoingMail } from '../apps/server/src/mail/outgoing-mail.interface.js'

const EMAIL = 'reset@example.com'
const OLD_PASSWORD = 'old-password-1'
const NEW_PASSWORD = 'new-password-2'
const BASE_URL = 'https://app.example.com'

class CapturingMailer implements Mailer {
  readonly sent: OutgoingMail[] = []

  async send(mail: OutgoingMail): Promise<Result<void, Error>> {
    this.sent.push(mail)
    return ok(undefined)
  }

  lastTo(email: string): OutgoingMail {
    const mail = [...this.sent].reverse().find((entry) => entry.to === email)
    if (!mail) {
      throw new Error(`no mail captured for ${email}`)
    }
    return mail
  }
}

let db: Database
let auth: AuthService
let mailer: CapturingMailer

// A fresh service per test keeps the per-email rate limiter (a
// per-instance window) from leaking between tests.
function makeResets(): PasswordResetService {
  return new PasswordResetService(db, auth, mailer)
}

function tokenFromMail(mail: OutgoingMail): string {
  const match = /token=([A-Za-z0-9_-]+)/.exec(mail.text)
  if (!match?.[1]) {
    throw new Error('mail carried no reset token')
  }
  return match[1]
}

beforeAll(async () => {
  db = createDatabase(':memory:')
  await migrateDatabase(db)
  auth = new AuthService(db, 'test-secret-that-is-long-enough')
  mailer = new CapturingMailer()
  for (const email of [EMAIL, 'limited@example.com']) {
    const registered = await auth.register(email, OLD_PASSWORD)
    if (!registered.ok) {
      throw new Error('registration setup failed')
    }
  }
})

describe('password reset requests', () => {
  it('sends a reset link for a known email', async () => {
    await makeResets().requestReset(EMAIL, BASE_URL)
    const mail = mailer.lastTo(EMAIL)
    expect(mail.text).toContain(`${BASE_URL}/reset-password?token=dcr_`)
  })

  it('stays silent for an unknown email: no mail, no token row', async () => {
    const tokensBefore = await db.getRepository(PasswordResetTokenEntity).count()
    const mailBefore = mailer.sent.length
    await makeResets().requestReset('nobody@example.com', BASE_URL)
    expect(mailer.sent).toHaveLength(mailBefore)
    expect(await db.getRepository(PasswordResetTokenEntity).count()).toBe(tokensBefore)
  })

  it('rate-limits repeated requests for the same email', async () => {
    const resets = makeResets()
    for (let index = 0; index < 5; index += 1) {
      await resets.requestReset('limited@example.com', BASE_URL)
    }
    const mails = mailer.sent.filter((mail) => mail.to === 'limited@example.com')
    expect(mails).toHaveLength(3)
  })
})

describe('password reset confirmation', () => {
  it('resets the password, kills every session, and burns the token', async () => {
    const resets = makeResets()
    const session = await auth.login(EMAIL, OLD_PASSWORD)
    if (!session.ok) {
      throw new Error('login setup failed')
    }
    const refreshToken = session.value.refreshToken

    await resets.requestReset(EMAIL, BASE_URL)
    const token = tokenFromMail(mailer.lastTo(EMAIL))

    const confirmed = await resets.confirmReset(token, NEW_PASSWORD)
    expect(confirmed.ok).toBe(true)

    const oldLogin = await auth.login(EMAIL, OLD_PASSWORD)
    expect(oldLogin.ok).toBe(false)
    const newLogin = await auth.login(EMAIL, NEW_PASSWORD)
    expect(newLogin.ok).toBe(true)

    // The pre-reset session is revoked: its refresh token is dead.
    const refreshed = await auth.refreshSession(refreshToken)
    expect(refreshed.ok).toBe(false)

    // Single use: the same link cannot reset a second time.
    const replayed = await resets.confirmReset(token, 'another-password-3')
    expect(replayed.ok).toBe(false)
  })

  it('rejects an unknown token with the generic problem', async () => {
    const result = await makeResets().confirmReset('dcr_doesnotexist', NEW_PASSWORD)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.title).toBe('Invalid Reset Link')
    }
  })

  it('rejects an expired token', async () => {
    const resets = makeResets()
    await resets.requestReset(EMAIL, BASE_URL)
    const token = tokenFromMail(mailer.lastTo(EMAIL))
    const tokens = db.getRepository(PasswordResetTokenEntity)
    const rows = await tokens.find({ order: { id: 'DESC' }, take: 1 })
    const row = rows[0]
    if (!row) {
      throw new Error('token row missing')
    }
    row.expiresAt = String(Math.floor(Date.now() / 1000) - 60)
    await tokens.save(row)
    const result = await resets.confirmReset(token, 'expired-password-4')
    expect(result.ok).toBe(false)
  })

  it('a newer request retires the older link', async () => {
    const resets = makeResets()
    await resets.requestReset(EMAIL, BASE_URL)
    const firstToken = tokenFromMail(mailer.lastTo(EMAIL))
    await resets.requestReset(EMAIL, BASE_URL)
    const secondToken = tokenFromMail(mailer.lastTo(EMAIL))
    expect(secondToken).not.toBe(firstToken)
    const stale = await resets.confirmReset(firstToken, 'stale-password-5')
    expect(stale.ok).toBe(false)
    const fresh = await resets.confirmReset(secondToken, 'fresh-password-6')
    expect(fresh.ok).toBe(true)
  })

  it('rejects a too-short new password without burning the token', async () => {
    const resets = makeResets()
    await resets.requestReset(EMAIL, BASE_URL)
    const token = tokenFromMail(mailer.lastTo(EMAIL))
    const tooShort = await resets.confirmReset(token, 'short')
    expect(tooShort.ok).toBe(false)
    if (!tooShort.ok) {
      expect(tooShort.error.title).toBe('Invalid Password')
    }
    const retry = await resets.confirmReset(token, 'proper-password-7')
    expect(retry.ok).toBe(true)
  })
})
