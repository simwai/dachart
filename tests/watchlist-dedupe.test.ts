import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  addGuestWatchlistItem,
  loadGuestWorkspace,
  saveGuestWorkspace,
} from '../apps/web/src/guest/guest-workspace-helpers.js'
import { useWatchlistStore } from '../apps/web/src/stores/watchlist-store.js'
import { type WatchlistItemView } from '../packages/shared/src/watchlist-item-view.interface.js'

class FakeStorage {
  private _map = new Map<string, string>()

  getItem(key: string): string | null {
    return this._map.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this._map.set(key, value)
  }

  removeItem(key: string): void {
    this._map.delete(key)
  }
}

const storage = new FakeStorage()

beforeEach(() => {
  storage.removeItem('dachart.guest.workspace.v1')
  vi.stubGlobal('window', { localStorage: storage })
  vi.stubGlobal('localStorage', storage)
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function item(id: string, symbolId: string, source: 'bybit' | 'yahoo'): WatchlistItemView {
  return { id, symbolId, source, createdAt: '1700000000' }
}

// Simon's report (2027-01-02): the same symbol could be added to the
// same watchlist repeatedly and landed as separate rows. The server
// already rejects a duplicate add with a 409, but the guest path (and
// the store in front of both paths) appended unconditionally.
describe('watchlist duplicates (job 9)', () => {
  it('adding a symbol that is already on the list is a no-op keeping the existing row', async () => {
    const store = useWatchlistStore()
    await store.load(undefined)
    await store.add(undefined, { symbolId: 'BTCUSDT', source: 'bybit' })
    const firstId = store.items[0]?.id
    await store.add(undefined, { symbolId: 'BTCUSDT', source: 'bybit' })
    expect(store.items).toHaveLength(1)
    expect(store.items[0]?.id).toBe(firstId)
    expect(loadGuestWorkspace().watchlist).toHaveLength(1)
  })

  it('the same symbol from a different source is a different identity and may be added', async () => {
    const store = useWatchlistStore()
    await store.load(undefined)
    await store.add(undefined, { symbolId: 'BTCUSDT', source: 'bybit' })
    await store.add(undefined, { symbolId: 'BTCUSDT', source: 'yahoo' })
    expect(store.items).toHaveLength(2)
  })

  it('the guest persistence helper itself refuses a duplicate identity', () => {
    addGuestWatchlistItem(item('a', 'ETHUSDT', 'bybit'))
    addGuestWatchlistItem(item('b', 'ETHUSDT', 'bybit'))
    const saved = loadGuestWorkspace().watchlist
    expect(saved).toHaveLength(1)
    expect(saved[0]?.id).toBe('a')
  })

  it('duplicates already saved in a guest list are deduped on load, keeping the earliest row, and the saved list is cleaned', async () => {
    saveGuestWorkspace({
      layouts: [],
      drawingsByLayout: {},
      scripts: [],
      watchlist: [
        item('first', 'SOLUSDT', 'bybit'),
        item('dupe', 'SOLUSDT', 'bybit'),
        item('other', 'ETHUSDT', 'bybit'),
      ],
    })
    const store = useWatchlistStore()
    await store.load(undefined)
    expect(store.items.map((entry) => entry.id)).toEqual(['first', 'other'])
    expect(loadGuestWorkspace().watchlist.map((entry) => entry.id)).toEqual(['first', 'other'])
  })
})
