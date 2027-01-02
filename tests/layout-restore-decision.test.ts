import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defaultLayoutState, type PaneState } from '../packages/shared/src/layout.js'
import { type GuestWorkspace } from '../apps/web/src/guest/guest-workspace.interface.js'
import { saveGuestWorkspace } from '../apps/web/src/guest/guest-workspace-helpers.js'
import { shouldRestoreStudies } from '../apps/web/src/layout-restore-decision.js'
import { useLayoutStore } from '../apps/web/src/stores/layout-store.js'

// The bottom panel remounted on a fresh guest's first live apply:
// the first autosave gave the layout its first id, the chart view's
// activeId watcher read that as a layout switch and restored the
// studies, which clears every applied study before re-running it.
// The store's own contract separates the transitions — a switch
// replaces the panes array, a first save only assigns the id — and
// these tests pin the watcher decision on exactly that contract.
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
const PANES_A: readonly PaneState[] = defaultLayoutState().panes
const PANES_B: readonly PaneState[] = defaultLayoutState().panes

describe('shouldRestoreStudies', () => {
  it('does not restore when a fresh layout gains its first id on save', () => {
    expect(shouldRestoreStudies('guest-1', undefined, PANES_A, PANES_A)).toBe(false)
  })

  it('restores on a real switch, where the panes are replaced', () => {
    expect(shouldRestoreStudies('layout-2', 'layout-1', PANES_B, PANES_A)).toBe(true)
  })

  it('restores when an unsaved layout replaces a saved one', () => {
    expect(shouldRestoreStudies(undefined, 'layout-1', PANES_B, PANES_A)).toBe(true)
  })

  it('does not restore when the id did not change at all', () => {
    expect(shouldRestoreStudies('layout-1', 'layout-1', PANES_B, PANES_A)).toBe(false)
    expect(shouldRestoreStudies(undefined, undefined, PANES_B, PANES_A)).toBe(false)
  })
})

describe('chart view watcher wiring', () => {
  it('routes the restore through the decision, watching panes beside the id', () => {
    const view = readFileSync(join(process.cwd(), 'apps/web/src/views/chart-view.vue'), 'utf8')
    expect(view).toContain('[() => layout.activeId, () => layout.panes]')
    expect(view).toContain('shouldRestoreStudies(id, previousId, panes, previousPanes)')
  })
})

describe('layout store transitions behind the decision', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
    vi.stubGlobal('window', { localStorage: storage })
    vi.stubGlobal('localStorage', storage)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('the first guest save assigns the id without touching the panes', async () => {
    const store = useLayoutStore()
    await store.load(undefined)
    expect(store.activeId).toBeUndefined()
    store.updatePane(0, { timeframe: '1h' })
    const panesAfterEdit = store.panes
    await vi.advanceTimersByTimeAsync(1_000)
    expect(store.activeId).toBeTypeOf('string')
    expect(store.panes).toBe(panesAfterEdit)
    expect(shouldRestoreStudies(store.activeId, undefined, store.panes, panesAfterEdit)).toBe(false)
  })

  it('a switch to another saved layout replaces the panes', async () => {
    const workspace: GuestWorkspace = {
      layouts: [
        {
          id: 'layout-1',
          name: 'One',
          state: defaultLayoutState(),
          createdAt: '1700000000',
          updatedAt: '1700000000',
        },
        {
          id: 'layout-2',
          name: 'Two',
          state: defaultLayoutState(),
          createdAt: '1700000000',
          updatedAt: '1700000000',
        },
      ],
      drawingsByLayout: {},
      scripts: [],
      watchlist: [],
    }
    saveGuestWorkspace(workspace)
    const store = useLayoutStore()
    await store.load(undefined)
    expect(store.activeId).toBe('layout-1')
    const panesBefore = store.panes
    store.activate('layout-2')
    expect(store.panes).not.toBe(panesBefore)
    expect(shouldRestoreStudies('layout-2', 'layout-1', store.panes, panesBefore)).toBe(true)
  })
})
