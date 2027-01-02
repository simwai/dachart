// Two users throughout, to prove per-user isolation: a script is never
// visible to, or mutable by, another account.

import { beforeAll, describe, expect, it } from 'vitest'

import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { type PageRequest } from '../apps/server/src/workspace/page-request.interface.js'
import { type ScriptRecord } from '../apps/server/src/workspace/script-record.interface.js'
import { ScriptService } from '../apps/server/src/workspace/script-service.js'

const FIRST_PAGE: PageRequest = { cursor: undefined, limit: 50 }

async function scriptItems(userId: number): Promise<ScriptRecord[]> {
  return (await scripts.list(userId, FIRST_PAGE)).items
}

let db: Database
let scripts: ScriptService
let userA = 0
let userB = 0

const SOURCE_A = '//@version=5\nindicator("A")\nplot(close)\n'
const SOURCE_B = '//@version=5\nindicator("B")\nplot(open)\n'
const SOURCE_STRATEGY = '//@version=5\nstrategy("S")\nstrategy.entry("L", strategy.long)\n'
const SOURCE_UNDECLARED = '//@version=5\nplot(close)\n'

beforeAll(async () => {
  db = createDatabase(':memory:')
  await migrateDatabase(db)
  scripts = new ScriptService(db)
  const now = epochSecondsNow()
  const users = db.getRepository(UserEntity)
  const inserted = await users.save([
    users.create({ email: 'a@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
    users.create({ email: 'b@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
  ])
  userA = inserted[0]?.id ?? 0
  userB = inserted[1]?.id ?? 0
})

describe('ScriptService', () => {
  it('creates, lists, updates and removes a script for its owner only', async () => {
    const created = await scripts.create(userA, 'EMA Study', SOURCE_A)
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const id = created.value.id
    expect(created.value.source).toBe(SOURCE_A)

    expect(await scriptItems(userA)).toHaveLength(1)
    expect(await scriptItems(userB)).toHaveLength(0)

    const duplicate = await scripts.create(userA, 'EMA Study', SOURCE_B)
    expect(duplicate.ok).toBe(false)
    if (!duplicate.ok) {
      expect(duplicate.error.status).toBe(409)
    }

    // The same name is a separate, legal script for the other user.
    const other = await scripts.create(userB, 'EMA Study', SOURCE_B)
    expect(other.ok).toBe(true)

    const updated = await scripts.update(userA, id, 'EMA Study v2', SOURCE_B)
    expect(updated.ok).toBe(true)
    if (updated.ok) {
      expect(updated.value.source).toBe(SOURCE_B)
      expect(updated.value.name).toBe('EMA Study v2')
    }

    const foreign = await scripts.update(userB, id, 'Hijack', SOURCE_A)
    expect(foreign.ok).toBe(false)
    if (!foreign.ok) {
      expect(foreign.error.status).toBe(404)
    }
    const after = await scriptItems(userA)
    expect(after[0]?.source).toBe(SOURCE_B)

    const foreignRemove = await scripts.remove(userB, id)
    expect(foreignRemove.ok).toBe(false)
    const removed = await scripts.remove(userA, id)
    expect(removed.ok).toBe(true)
    expect(await scriptItems(userA)).toHaveLength(0)
    const again = await scripts.remove(userA, id)
    expect(again.ok).toBe(false)
  })

  it('reads a single script for its owner and 404s for anyone else', async () => {
    const created = await scripts.create(userA, 'Solo Read', SOURCE_A)
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const id = created.value.id

    const own = await scripts.getById(userA, id)
    expect(own.ok).toBe(true)
    if (own.ok) {
      expect(own.value.name).toBe('Solo Read')
      expect(own.value.source).toBe(SOURCE_A)
    }

    const foreign = await scripts.getById(userB, id)
    expect(foreign.ok).toBe(false)
    if (!foreign.ok) {
      expect(foreign.error.status).toBe(404)
    }

    const missing = await scripts.getById(userA, id + 100_000)
    expect(missing.ok).toBe(false)
    if (!missing.ok) {
      expect(missing.error.status).toBe(404)
    }

    await scripts.remove(userA, id)
  })

  it('derives the kind from the source declaration and keeps it in step', async () => {
    const indicator = await scripts.create(userA, 'Kind Indicator', SOURCE_A)
    expect(indicator.ok).toBe(true)
    if (indicator.ok) {
      expect(indicator.value.kind).toBe('indicator')
    }

    const strategy = await scripts.create(userA, 'Kind Strategy', SOURCE_STRATEGY)
    expect(strategy.ok).toBe(true)
    if (!strategy.ok) {
      return
    }
    expect(strategy.value.kind).toBe('strategy')

    // No declaration, no guessed kind.
    const undeclared = await scripts.create(userA, 'Kind Undeclared', SOURCE_UNDECLARED)
    expect(undeclared.ok).toBe(true)
    if (undeclared.ok) {
      expect(undeclared.value.kind).toBeUndefined()
      await scripts.remove(userA, undeclared.value.id)
    }

    // The kind follows the source across an update, in both directions.
    const id = strategy.value.id
    const demoted = await scripts.update(userA, id, 'Kind Strategy', SOURCE_B)
    expect(demoted.ok).toBe(true)
    if (demoted.ok) {
      expect(demoted.value.kind).toBe('indicator')
    }
    const listed = (await scriptItems(userA)).find((entry) => entry.id === id)
    expect(listed?.kind).toBe('indicator')
    const promoted = await scripts.update(userA, id, 'Kind Strategy', SOURCE_STRATEGY)
    expect(promoted.ok).toBe(true)
    if (promoted.ok) {
      expect(promoted.value.kind).toBe('strategy')
    }

    if (indicator.ok) {
      await scripts.remove(userA, indicator.value.id)
    }
    await scripts.remove(userA, id)
  })

  it('rejects empty names and empty sources with 400', async () => {
    const badName = await scripts.create(userA, '   ', SOURCE_A)
    expect(badName.ok).toBe(false)
    if (!badName.ok) {
      expect(badName.error.status).toBe(400)
    }
    const badSource = await scripts.create(userA, 'Fine', '')
    expect(badSource.ok).toBe(false)
    if (!badSource.ok) {
      expect(badSource.error.status).toBe(400)
    }
  })
})
