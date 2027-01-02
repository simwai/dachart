import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { studiesOfPane } from '../packages/shared/src/layout.js'
import { EXAMPLE_LAYOUTS } from '../apps/web/src/utils/examples/example-layouts'
import { isFirstRun, markFirstRunSeen } from '../apps/web/src/first-run'
import { EMA_50_200_EXAMPLE } from '../apps/web/src/pine/sample-scripts'
import { useLayoutStore } from '../apps/web/src/stores/layout-store.js'
import { useSavePromptStore } from '../apps/web/src/stores/save-prompt-store.js'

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

describe('first-run marker', () => {
  it('is a first run until marked seen, then never again', () => {
    expect(isFirstRun()).toBe(true)
    markFirstRunSeen()
    expect(isFirstRun()).toBe(false)
  })
})

describe('first screen seeding', () => {
  it('a first guest visit opens on the example layout with its strategy applied', async () => {
    const store = useLayoutStore()
    await store.load(undefined)
    const example = EXAMPLE_LAYOUTS[0]
    expect(example).toBeDefined()
    expect(store.activeId).toBeUndefined()
    expect(store.name).toBe(example?.name)
    expect(store.panes).toHaveLength(1)
    const pane = store.panes[0]
    expect(pane?.symbolId).toBe('BTCUSDC')
    expect(pane?.source).toBe('bybit')
    expect(pane?.timeframe).toBe('4h')
    const studies = pane ? studiesOfPane(pane) : []
    expect(studies).toHaveLength(1)
    expect(studies[0]?.source).toBe(EMA_50_200_EXAMPLE.source)
    // Seeding consumed the first run: the welcome is a one-time door.
    expect(isFirstRun()).toBe(false)
  })

  it('a later visit with no saved layouts falls back to the plain default', async () => {
    markFirstRunSeen()
    const store = useLayoutStore()
    await store.load(undefined)
    expect(store.panes).toHaveLength(2)
    const studies = store.panes.flatMap((pane) => studiesOfPane(pane))
    expect(studies).toHaveLength(0)
  })

  it('a guest with a saved layout gets that layout, never the example', async () => {
    const first = useLayoutStore()
    await first.load(undefined)
    first.updatePane(0, { timeframe: '1h' })
    await vi.advanceTimersByTimeAsync(1000)
    expect(first.activeId).toBeDefined()

    setActivePinia(createPinia())
    const second = useLayoutStore()
    await second.load(undefined)
    expect(second.activeId).toBe(first.activeId)
    expect(second.panes[0]?.timeframe).toBe('1h')
  })
})

describe('save prompt store', () => {
  it('shows on a guest save, and a dismissal is remembered across stores', async () => {
    const first = useSavePromptStore()
    expect(first.visible).toBe(false)
    first.noteGuestSave()
    // The prompt's moment resolves through the durable WFO
    // store check (a detached optimisation job would hold it);
    // with no job anywhere it shows as soon as that read lands.
    await vi.advanceTimersByTimeAsync(1)
    expect(first.visible).toBe(true)
    first.dismiss()
    expect(first.visible).toBe(false)

    setActivePinia(createPinia())
    const second = useSavePromptStore()
    second.noteGuestSave()
    await vi.advanceTimersByTimeAsync(1)
    expect(second.visible).toBe(false)
  })

  it('close hides without remembering, so a later save can prompt again', async () => {
    const store = useSavePromptStore()
    store.noteGuestSave()
    await vi.advanceTimersByTimeAsync(1)
    expect(store.visible).toBe(true)
    store.close()
    expect(store.visible).toBe(false)
    store.noteGuestSave()
    await vi.advanceTimersByTimeAsync(1)
    expect(store.visible).toBe(true)
  })
})
