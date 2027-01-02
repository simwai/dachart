import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defaultLayoutState } from '../packages/shared/src/layout.js'
import { type LayoutState } from '../packages/shared/src/layout-state.interface.js'
import {
  importGuestWorkspace,
  remapLayoutScriptIds,
} from '../apps/web/src/guest/guest-migration.js'
import {
  loadGuestWorkspace,
  saveGuestWorkspace,
} from '../apps/web/src/guest/guest-workspace-helpers.js'
import { type GuestWorkspace } from '../apps/web/src/guest/guest-workspace.interface.js'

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

const WORKSPACE_KEY = 'dachart.guest.workspace.v1'
const PROGRESS_KEY = 'dachart.guest.import.v1'

function guestWorkspace(): GuestWorkspace {
  const base = defaultLayoutState()
  const state: LayoutState = {
    panes: base.panes.map((pane, index) =>
      index === 0
        ? {
            ...pane,
            studies: [
              {
                id: 'inst-1',
                name: 'My Script',
                source: "indicator('My Script')",
                scriptId: 'local-script-1',
              },
            ],
          }
        : pane,
    ),
  }
  return {
    layouts: [
      { id: 'local-layout-1', name: 'Guest layout', state, createdAt: '1', updatedAt: '1' },
    ],
    drawingsByLayout: {
      'local-layout-1': [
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
      ],
    },
    scripts: [
      {
        id: 'local-script-1',
        name: 'My Script',
        source: "indicator('My Script')",
        createdAt: '1',
        updatedAt: '1',
      },
    ],
    watchlist: [{ id: 'w1', symbolId: 'ETHUSDT', source: 'bybit', createdAt: '1' }],
  }
}

interface RecordedCall {
  readonly method: string
  readonly url: string
  readonly body: unknown
}

function stubApi(failScriptPosts = 0): RecordedCall[] {
  const calls: RecordedCall[] = []
  let scriptAttempts = 0
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body: unknown =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined
    calls.push({ method, url, body })
    const json = (status: number, value: unknown): Response =>
      new Response(JSON.stringify(value), {
        status,
        headers: { 'content-type': 'application/json' },
      })
    if (url === '/api/v1/scripts' && method === 'POST') {
      scriptAttempts += 1
      if (scriptAttempts <= failScriptPosts) {
        return json(500, { title: 'boom', status: 500 })
      }
      const posted = body as { name: string; source: string }
      return json(201, { id: 'srv-script-1', ...posted, createdAt: '2', updatedAt: '2' })
    }
    if (url === '/api/v1/layouts' && method === 'POST') {
      const posted = body as { name: string; state: LayoutState }
      return json(201, { id: 'srv-layout-1', ...posted, createdAt: '2', updatedAt: '2' })
    }
    if (url === '/api/v1/layouts/srv-layout-1/drawings' && method === 'PUT') {
      return json(200, {
        layoutId: 'srv-layout-1',
        drawings: (body as { drawings: unknown[] }).drawings,
      })
    }
    if (url === '/api/v1/watchlist' && method === 'GET') {
      return json(200, { data: [], nextCursor: null })
    }
    if (url === '/api/v1/watchlist' && method === 'POST') {
      const posted = body as { symbolId: string; source: string }
      return json(201, { id: 'srv-watch-1', ...posted, createdAt: '2' })
    }
    throw new Error(`unexpected call ${method} ${url}`)
  })
  return calls
}

beforeEach(() => {
  storage.removeItem(WORKSPACE_KEY)
  storage.removeItem(PROGRESS_KEY)
  vi.stubGlobal('window', { localStorage: storage })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('remapLayoutScriptIds', () => {
  it('rewrites study script ids through the import map', () => {
    const layout = guestWorkspace().layouts[0]
    if (layout === undefined) {
      throw new Error('fixture workspace has no layout')
    }
    const state = layout.state
    const remapped = remapLayoutScriptIds(state, { 'local-script-1': 'srv-script-1' })
    expect(remapped.panes[0]?.studies?.[0]?.scriptId).toBe('srv-script-1')
    expect(state.panes[0]?.studies?.[0]?.scriptId).toBe('local-script-1')
  })
})

describe('importGuestWorkspace', () => {
  it('imports scripts, layouts with remapped ids, drawings and watchlist, then clears the local copy', async () => {
    saveGuestWorkspace(guestWorkspace())
    const calls = stubApi()
    await expect(importGuestWorkspace('token-1')).resolves.toBe(true)

    const layoutPost = calls.find((call) => call.url === '/api/v1/layouts')
    const postedState = (layoutPost?.body as { state: LayoutState }).state
    expect(postedState.panes[0]?.studies?.[0]?.scriptId).toBe('srv-script-1')
    expect(calls.some((call) => call.method === 'PUT' && call.url.includes('drawings'))).toBe(true)
    expect(calls.some((call) => call.method === 'POST' && call.url === '/api/v1/watchlist')).toBe(
      true,
    )
    expect(loadGuestWorkspace().layouts).toEqual([])
    expect(storage.getItem(PROGRESS_KEY)).toBeNull()
  })

  it('imports once: a second run has nothing left to send', async () => {
    saveGuestWorkspace(guestWorkspace())
    const calls = stubApi()
    await importGuestWorkspace('token-1')
    const sent = calls.length
    await expect(importGuestWorkspace('token-1')).resolves.toBe(true)
    expect(calls.length).toBe(sent)
  })

  it('keeps the local workspace and resumes without duplicates after a failure', async () => {
    saveGuestWorkspace(guestWorkspace())
    const failing = stubApi(1)
    await expect(importGuestWorkspace('token-1')).resolves.toBe(false)
    expect(loadGuestWorkspace().layouts).toHaveLength(1)
    expect(failing.filter((call) => call.url === '/api/v1/layouts')).toHaveLength(0)

    const retry = stubApi()
    await expect(importGuestWorkspace('token-1')).resolves.toBe(true)
    expect(retry.filter((call) => call.url === '/api/v1/scripts')).toHaveLength(1)
    expect(retry.filter((call) => call.url === '/api/v1/layouts')).toHaveLength(1)
    expect(loadGuestWorkspace().layouts).toEqual([])
  })

  it('does nothing when there is no guest work', async () => {
    const calls = stubApi()
    await expect(importGuestWorkspace('token-1')).resolves.toBe(true)
    expect(calls).toEqual([])
  })
})
