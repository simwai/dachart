// Feedback submissions at the service layer: a signed-in submission is
// tied to its account, a signed-out one may carry a typed address, and
// the operator inbox reads newest first across pages.

import { beforeAll, describe, expect, it } from 'vitest'

import { AuthService } from '../apps/server/src/auth/auth-service.js'
import { createDatabase, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { FeedbackService } from '../apps/server/src/workspace/feedback-service.js'

let db: Database
let feedback: FeedbackService
let userId = 0

beforeAll(async () => {
  db = createDatabase(':memory:')
  await migrateDatabase(db)
  feedback = new FeedbackService(db)
  const auth = new AuthService(db, 'test-secret-that-is-long-enough')
  const registered = await auth.register('sender@example.com', 'sender-password-1')
  if (!registered.ok) {
    throw new Error('registration setup failed')
  }
  userId = registered.value.auth.user.id
})

describe('feedback submissions', () => {
  it('stores a signed-in submission under the account email', async () => {
    const result = await feedback.submit({
      userId,
      email: 'ignored@example.com',
      category: 'bug',
      message: 'The chart flickers on resize.',
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.email).toBe('sender@example.com')
      expect(result.value.category).toBe('bug')
    }
  })

  it('stores a signed-out submission with its typed address', async () => {
    const result = await feedback.submit({
      userId: undefined,
      email: 'visitor@example.com',
      category: 'idea',
      message: 'Please add a dark red theme.',
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.email).toBe('visitor@example.com')
    }
  })

  it('stores a signed-out submission without any address', async () => {
    const result = await feedback.submit({
      userId: undefined,
      email: undefined,
      category: 'other',
      message: 'Just saying hello.',
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.email).toBeNull()
    }
  })

  it('rejects an empty message and a malformed typed address', async () => {
    const empty = await feedback.submit({
      userId: undefined,
      email: undefined,
      category: 'bug',
      message: '   ',
    })
    expect(empty.ok).toBe(false)
    const malformed = await feedback.submit({
      userId: undefined,
      email: 'not-an-email',
      category: 'bug',
      message: 'Something broke.',
    })
    expect(malformed.ok).toBe(false)
  })

  it('lists the inbox newest first and pages by cursor', async () => {
    const firstPage = await feedback.list({ cursor: undefined, limit: 2 })
    expect(firstPage.items).toHaveLength(2)
    expect(firstPage.items[0]?.message).toBe('Just saying hello.')
    expect(firstPage.nextCursor).not.toBeNull()
    const secondPage = await feedback.list({
      cursor: firstPage.nextCursor ?? undefined,
      limit: 2,
    })
    expect(secondPage.items).toHaveLength(1)
    expect(secondPage.items[0]?.message).toBe('The chart flickers on resize.')
    expect(secondPage.nextCursor).toBeNull()
  })
})
