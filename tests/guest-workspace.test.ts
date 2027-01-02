import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defaultLayoutState } from '../packages/shared/src/layout.js'
import {
  clearGuestWorkspace,
  deleteGuestLayout,
  guestDrawingsFor,
  guestWorkspaceHasWork,
  loadGuestWorkspace,
  parseGuestWorkspace,
  saveGuestWorkspace,
  setGuestDrawings,
  upsertGuestLayout,
} from '../apps/web/src/guest/guest-workspace-helpers.js'
import { type GuestWorkspace } from '../apps/web/src/guest/guest-workspace.interface.js'
import { type LayoutView } from '../packages/shared/src/layout-view.interface.js'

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

function layoutView(id: string, name: string): LayoutView {
  return {
    id,
    name,
    state: defaultLayoutState(),
    createdAt: '1700000000',
    updatedAt: '1700000000',
  }
}

beforeEach(() => {
  storage.removeItem('dachart.guest.workspace.v1')
  vi.stubGlobal('window', { localStorage: storage })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('guest workspace storage', () => {
  it('round-trips layouts, drawings, scripts and watchlist through storage', () => {
    const workspace: GuestWorkspace = {
      layouts: [layoutView('l1', 'Mine')],
      drawingsByLayout: { l1: [] },
      scripts: [
        { id: 's1', name: 'Script', source: '//@version=5', createdAt: '1', updatedAt: '1' },
      ],
      watchlist: [{ id: 'w1', symbolId: 'BTCUSDT', source: 'bybit', createdAt: '1' }],
    }
    saveGuestWorkspace(workspace)
    expect(loadGuestWorkspace()).toEqual(workspace)
  })

  it('degrades a corrupt blob to an empty workspace', () => {
    storage.setItem('dachart.guest.workspace.v1', '{not json')
    expect(loadGuestWorkspace()).toEqual({
      layouts: [],
      drawingsByLayout: {},
      scripts: [],
      watchlist: [],
    })
    expect(parseGuestWorkspace(null).layouts).toEqual([])
  })

  it('keeps the valid collections when one collection is corrupt', () => {
    storage.setItem(
      'dachart.guest.workspace.v1',
      JSON.stringify({
        layouts: [layoutView('l1', 'Mine')],
        drawingsByLayout: {},
        scripts: [{ bogus: true }],
        watchlist: [],
      }),
    )
    const workspace = loadGuestWorkspace()
    expect(workspace.layouts.map((entry) => entry.id)).toEqual(['l1'])
    expect(workspace.scripts).toEqual([])
  })

  it('reports work only when something was actually saved', () => {
    expect(guestWorkspaceHasWork(loadGuestWorkspace())).toBe(false)
    upsertGuestLayout(layoutView('l1', 'Mine'))
    expect(guestWorkspaceHasWork(loadGuestWorkspace())).toBe(true)
  })

  it('deleting a layout takes its drawings with it', () => {
    upsertGuestLayout(layoutView('l1', 'Mine'))
    setGuestDrawings('l1', [
      {
        id: 'd1',
        kind: 'trendline',
        paneIndex: 0,
        color: '#ff0000',
        anchors: [
          { timeMs: 1, price: 2 },
          { timeMs: 3, price: 4 },
        ],
      },
    ])
    expect(guestDrawingsFor('l1')).toHaveLength(1)
    deleteGuestLayout('l1')
    expect(loadGuestWorkspace().layouts).toEqual([])
    expect(guestDrawingsFor('l1')).toEqual([])
  })

  it('clearing removes the whole workspace', () => {
    upsertGuestLayout(layoutView('l1', 'Mine'))
    clearGuestWorkspace()
    expect(guestWorkspaceHasWork(loadGuestWorkspace())).toBe(false)
  })
})
