import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useSettingsStore } from '../apps/web/src/stores/settings-store.js'
import { DEFAULT_TABLE_DENSITY } from '../apps/web/src/table-density.js'

// The density choice is a reading-mode preference for the app's data
// tables: compact by default (those tables are scanned, not read),
// persisted like every other settings-store preference, and reported
// through the one analytics wrapper when a user changes it -- a
// control without an event is not done.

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

  clear(): void {
    this._map.clear()
  }
}

const storage = new FakeStorage()
const track = vi.fn()

beforeEach(() => {
  storage.clear()
  track.mockClear()
  vi.stubGlobal('window', {
    localStorage: storage,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    umami: { track },
  })
  vi.stubGlobal('localStorage', storage)
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('table density preference', () => {
  it('defaults to compact for the data tables', () => {
    const store = useSettingsStore()
    expect(DEFAULT_TABLE_DENSITY).toBe('compact')
    expect(store.tableDensity).toBe('compact')
  })

  it('persists a change and reloads it on the next store', () => {
    const store = useSettingsStore()
    store.setTableDensity('comfortable')
    expect(store.tableDensity).toBe('comfortable')
    expect(storage.getItem('dachart.settings.tableDensity')).toBe('comfortable')

    setActivePinia(createPinia())
    expect(useSettingsStore().tableDensity).toBe('comfortable')
  })

  it('fires the named density event with the chosen value only', () => {
    const store = useSettingsStore()
    store.setTableDensity('comfortable')
    expect(track).toHaveBeenCalledWith('density_changed', { density: 'comfortable' })
  })

  it('ignores an unknown value and a repeat of the current one', () => {
    const store = useSettingsStore()
    store.setTableDensity('roomy')
    expect(store.tableDensity).toBe('compact')
    store.setTableDensity('compact')
    expect(track).not.toHaveBeenCalled()
    expect(storage.getItem('dachart.settings.tableDensity')).toBeNull()
  })

  it('falls back to the default on a stored value it does not know', () => {
    storage.setItem('dachart.settings.tableDensity', 'roomy')
    expect(useSettingsStore().tableDensity).toBe('compact')
  })
})

describe('table density wiring', () => {
  const read = (path: string): string => readFileSync(join(process.cwd(), path), 'utf8')

  it('both data panels carry the density attribute and the toggle', () => {
    for (const panel of ['strategy-tester.vue', 'wfo-panel.vue']) {
      const source = read(`apps/web/src/components/${panel}`)
      expect(source).toContain(':data-density="settings.tableDensity"')
      expect(source).toContain('<DensityToggle />')
    }
  })

  it('the toggle offers both densities through the settings store', () => {
    const source = read('apps/web/src/components/density-toggle.vue')
    expect(source).toContain('data-testid="density-toggle"')
    expect(source).toContain('TABLE_DENSITIES')
    expect(source).toContain('settings.setTableDensity(density)')
  })

  it('compact density tightens table cells in the shared stylesheet', () => {
    const css = read('apps/web/src/styles.css')
    expect(css).toContain("[data-density='compact'] table td")
    expect(css).toContain("[data-density='compact'] table th")
  })

  it('the analytics catalogue names the event', () => {
    expect(read('apps/web/src/analytics.ts')).toContain("densityChanged: 'density_changed'")
  })
})
