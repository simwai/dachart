// Two users throughout, to prove per-user isolation: a layout or
// watchlist entry is never visible to, or mutable by, another account.

import { beforeAll, describe, expect, it } from 'vitest'

import { defaultLayoutState } from '../packages/shared/src/layout.js'
import { type LayoutState } from '../packages/shared/src/layout-state.interface.js'
import { createDatabase, epochSecondsNow, migrateDatabase } from '../apps/server/src/db/client.js'
import { type Database } from '../apps/server/src/db/database.type.js'
import { UserEntity } from '../apps/server/src/db/user-entity.js'
import { type LayoutRecord } from '../apps/server/src/workspace/layout-record.interface.js'
import { LayoutService } from '../apps/server/src/workspace/layout-service.js'
import { type WatchlistItemRecord } from '../apps/server/src/workspace/watchlist-item-record.interface.js'
import { type PageRequest } from '../apps/server/src/workspace/page-request.interface.js'
import { WatchlistService } from '../apps/server/src/workspace/watchlist-service.js'

const FIRST_PAGE: PageRequest = { cursor: undefined, limit: 50 }

async function layoutItems(userId: number): Promise<LayoutRecord[]> {
  return (await layouts.list(userId, FIRST_PAGE)).items
}

async function watchlistItems(userId: number): Promise<WatchlistItemRecord[]> {
  return (await watchlist.list(userId, FIRST_PAGE)).items
}

let db: Database
let layouts: LayoutService
let watchlist: WatchlistService
let userA = 0
let userB = 0

const OTHER_STATE: LayoutState = {
  panes: [{ symbolId: 'ETHUSDT', source: 'bybit', timeframe: '4h', chartType: 'heikin-ashi' }],
}

beforeAll(async () => {
  db = createDatabase(':memory:')
  await migrateDatabase(db)
  layouts = new LayoutService(db)
  watchlist = new WatchlistService(db)
  const now = epochSecondsNow()
  const users = db.getRepository(UserEntity)
  const inserted = await users.save([
    users.create({ email: 'a@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
    users.create({ email: 'b@example.com', passwordHash: 'x', createdAt: now, updatedAt: now }),
  ])
  userA = inserted[0]?.id ?? 0
  userB = inserted[1]?.id ?? 0
})

describe('LayoutService', () => {
  it('creates, lists, updates and removes a layout for its owner only', async () => {
    const created = await layouts.create(userA, 'Main', defaultLayoutState())
    expect(created.ok).toBe(true)
    if (!created.ok) {
      return
    }
    const id = created.value.id
    expect(created.value.state).toEqual(defaultLayoutState())

    expect(await layoutItems(userA)).toHaveLength(1)
    expect(await layoutItems(userB)).toHaveLength(0)

    const duplicate = await layouts.create(userA, 'Main', defaultLayoutState())
    expect(duplicate.ok).toBe(false)
    if (!duplicate.ok) {
      expect(duplicate.error.status).toBe(409)
    }

    const updated = await layouts.update(userA, id, 'Main', OTHER_STATE)
    expect(updated.ok).toBe(true)
    if (updated.ok) {
      expect(updated.value.state).toEqual(OTHER_STATE)
    }

    const foreign = await layouts.update(userB, id, 'Main', defaultLayoutState())
    expect(foreign.ok).toBe(false)
    if (!foreign.ok) {
      expect(foreign.error.status).toBe(404)
    }
    const after = await layoutItems(userA)
    expect(after[0]?.state).toEqual(OTHER_STATE)

    const foreignRemove = await layouts.remove(userB, id)
    expect(foreignRemove.ok).toBe(false)
    const removed = await layouts.remove(userA, id)
    expect(removed.ok).toBe(true)
    expect(await layoutItems(userA)).toHaveLength(0)
    const again = await layouts.remove(userA, id)
    expect(again.ok).toBe(false)
  })

  it('pages newest-first by id cursor, ending with a null cursor', async () => {
    const ids: number[] = []
    for (const name of ['Pg A', 'Pg B', 'Pg C']) {
      const created = await layouts.create(userA, name, defaultLayoutState())
      expect(created.ok).toBe(true)
      if (created.ok) {
        ids.push(created.value.id)
      }
    }
    const [a, b, c] = ids as [number, number, number]

    const first = await layouts.list(userA, { cursor: undefined, limit: 2 })
    expect(first.items.map((item) => item.id)).toEqual([c, b])
    expect(first.nextCursor).toBe(b)

    const second = await layouts.list(userA, { cursor: first.nextCursor ?? undefined, limit: 2 })
    expect(second.items.map((item) => item.id)).toEqual([a])
    expect(second.nextCursor).toBeNull()

    for (const id of ids) {
      await layouts.remove(userA, id)
    }
  })
})

describe('WatchlistService', () => {
  it('adds, lists and removes entries per user, rejecting duplicates', async () => {
    const added = await watchlist.add(userA, { symbolId: 'ETHUSDT', source: 'bybit' })
    expect(added.ok).toBe(true)
    if (!added.ok) {
      return
    }
    const id = added.value.id

    const duplicate = await watchlist.add(userA, { symbolId: 'ETHUSDT', source: 'bybit' })
    expect(duplicate.ok).toBe(false)
    if (!duplicate.ok) {
      expect(duplicate.error.status).toBe(409)
    }

    // The same symbol is a separate, legal entry for the other user
    const other = await watchlist.add(userB, { symbolId: 'ETHUSDT', source: 'bybit' })
    expect(other.ok).toBe(true)

    expect(await watchlistItems(userA)).toHaveLength(1)
    expect(await watchlistItems(userB)).toHaveLength(1)

    const foreignRemove = await watchlist.remove(userB, id)
    expect(foreignRemove.ok).toBe(false)
    const removed = await watchlist.remove(userA, id)
    expect(removed.ok).toBe(true)
    expect(await watchlistItems(userA)).toHaveLength(0)
  })

  it('pages in insertion order by id cursor, ending with a null cursor', async () => {
    const ids: number[] = []
    for (const symbolId of ['BTCUSDT', 'SOLUSDT', 'DOGEUSDT']) {
      const added = await watchlist.add(userA, { symbolId, source: 'bybit' })
      expect(added.ok).toBe(true)
      if (added.ok) {
        ids.push(added.value.id)
      }
    }
    const [a, b, c] = ids as [number, number, number]

    const first = await watchlist.list(userA, { cursor: undefined, limit: 2 })
    expect(first.items.map((item) => item.id)).toEqual([a, b])
    expect(first.nextCursor).toBe(b)

    const second = await watchlist.list(userA, { cursor: first.nextCursor ?? undefined, limit: 2 })
    expect(second.items.map((item) => item.id)).toEqual([c])
    expect(second.nextCursor).toBeNull()

    for (const id of ids) {
      await watchlist.remove(userA, id)
    }
  })
})
