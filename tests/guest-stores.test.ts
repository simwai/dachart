import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useLayoutStore } from '../apps/web/src/stores/layout-store.js'
import { usePineStore } from '../apps/web/src/stores/pine-store.js'
import { useWatchlistStore } from '../apps/web/src/stores/watchlist-store.js'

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
  storage.removeItem('dachart.pine.editorSession.v1')
  storage.removeItem('dachart.debug.breakpoints.v1')
  storage.removeItem('dachart.firstRun.v1')
  storage.removeItem('dachart.savePrompt.v1')
  vi.stubGlobal('window', { localStorage: storage })
  vi.stubGlobal('localStorage', storage)
  setActivePinia(createPinia())
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('guest stores', () => {
  it('boots the layout store without a token and seeds the default layout', async () => {
    const store = useLayoutStore()
    await store.load(undefined)
    expect(store.activeId).toBeUndefined()
    expect(store.panes.length).toBeGreaterThan(0)
    expect(store.error).toBeUndefined()
  })

  it('persists a guest layout edit across store instances (a reload)', async () => {
    const first = useLayoutStore()
    await first.load(undefined)
    // The first screen starts from the example layout (BTCUSDC 4h),
    // so the edit moves the pane off the example's own timeframe.
    first.updatePane(0, { timeframe: '1h' })
    expect(first.saveState).toBe('saving')
    await vi.advanceTimersByTimeAsync(1000)
    expect(first.saveState).toBe('saved')
    expect(first.activeId).toBeDefined()

    setActivePinia(createPinia())
    const second = useLayoutStore()
    await second.load(undefined)
    expect(second.activeId).toBe(first.activeId)
    expect(second.panes[0]?.timeframe).toBe('1h')
    expect(second.layouts).toHaveLength(1)
  })

  it('persists guest watchlist adds and removes locally', async () => {
    const first = useWatchlistStore()
    await first.load(undefined)
    await first.add(undefined, { symbolId: 'ETHUSDT', source: 'bybit' })
    expect(first.items).toHaveLength(1)
    expect(first.has({ symbolId: 'ETHUSDT', source: 'bybit' })).toBe(true)

    setActivePinia(createPinia())
    const second = useWatchlistStore()
    await second.load(undefined)
    expect(second.items).toHaveLength(1)
    const firstItem = second.items[0]
    if (firstItem === undefined) {
      throw new Error('watchlist reload lost its item')
    }
    await second.remove(undefined, firstItem.id)
    expect(second.items).toHaveLength(0)
  })

  it('persists a guest script save locally and reloads it', async () => {
    const first = usePineStore()
    await first.load(undefined)
    first.newDraft("indicator('Guest')", 'Guest script')
    await first.save(undefined)
    expect(first.activeId).toBeDefined()
    expect(first.scripts.map((entry) => entry.name)).toEqual(['Guest script'])

    setActivePinia(createPinia())
    const second = usePineStore()
    await second.load(undefined)
    expect(second.scripts.map((entry) => entry.name)).toEqual(['Guest script'])
  })
})
