import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  APP_THEME_STORAGE_KEY,
  DEFAULT_APP_THEME,
  isAppTheme,
  parseAppTheme,
} from '../apps/web/src/app-theme.js'
import { useSettingsStore } from '../apps/web/src/stores/settings-store.js'
import {
  activeChartTheme,
  CHART_THEME,
  CHART_THEME_DARK,
  CHART_THEME_LIGHT,
  chartThemeFor,
  setActiveChartTheme,
} from '../apps/web/src/utils/chart/chart-theme.js'

// The app theme is a brand decision before it is a preference: dark
// is the default on a first visit regardless of the OS setting, the
// stored choice wins after that, and every token the dark set defines
// has a light value -- the token-completeness test below is the
// regression net that keeps the two sets from drifting apart.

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
const dataset: Record<string, string> = {}

beforeEach(() => {
  storage.clear()
  track.mockClear()
  for (const key of Object.keys(dataset)) {
    Reflect.deleteProperty(dataset, key)
  }
  vi.stubGlobal('window', {
    localStorage: storage,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    umami: { track },
  })
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('document', { documentElement: { dataset } })
  setActivePinia(createPinia())
  setActiveChartTheme('dark')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('app theme model', () => {
  it('defaults to dark and parses only the two theme names', () => {
    expect(DEFAULT_APP_THEME).toBe('dark')
    expect(parseAppTheme('dark')).toBe('dark')
    expect(parseAppTheme('light')).toBe('light')
    expect(parseAppTheme('solarized')).toBeUndefined()
    expect(parseAppTheme('')).toBeUndefined()
    expect(parseAppTheme(undefined)).toBeUndefined()
    expect(parseAppTheme(42)).toBeUndefined()
    expect(isAppTheme('light')).toBe(true)
    expect(isAppTheme('auto')).toBe(false)
  })

  it('falls back to the default for a stored value that is not a theme', () => {
    storage.setItem(APP_THEME_STORAGE_KEY, 'sepia')
    const settings = useSettingsStore()
    expect(settings.appTheme).toBe('dark')
  })
})

describe('settings store theme state', () => {
  it('starts dark, applies data-theme and follows a stored light choice', () => {
    const settings = useSettingsStore()
    expect(settings.appTheme).toBe('dark')
    expect(dataset['theme']).toBe('dark')

    storage.setItem(APP_THEME_STORAGE_KEY, 'light')
    setActivePinia(createPinia())
    const returning = useSettingsStore()
    expect(returning.appTheme).toBe('light')
    expect(dataset['theme']).toBe('light')
  })

  it('persists a switch and reports it through the analytics wrapper', () => {
    const settings = useSettingsStore()
    settings.setAppTheme('light')
    expect(settings.appTheme).toBe('light')
    expect(storage.getItem(APP_THEME_STORAGE_KEY)).toBe('light')
    expect(dataset['theme']).toBe('light')
    expect(track).toHaveBeenCalledWith('theme_changed', { theme: 'light' })

    settings.setAppTheme('dark')
    expect(storage.getItem(APP_THEME_STORAGE_KEY)).toBe('dark')
    expect(track).toHaveBeenCalledWith('theme_changed', { theme: 'dark' })
  })

  it('pairs the Catppuccin editor themes with the app theme', () => {
    const settings = useSettingsStore()
    expect(settings.editorTheme.id).toBe('catppuccin-mocha')
    settings.setAppTheme('light')
    expect(settings.editorTheme.id).toBe('catppuccin-latte')
    settings.setAppTheme('dark')
    expect(settings.editorTheme.id).toBe('catppuccin-mocha')
  })

  it('lets an explicit editor pick outside the pair win in both themes', () => {
    const settings = useSettingsStore()
    settings.setEditorTheme('monokai')
    expect(settings.editorTheme.id).toBe('monokai')
    settings.setAppTheme('light')
    expect(settings.editorTheme.id).toBe('monokai')
  })
})

describe('chart theme selection', () => {
  it('keeps the dark chart colours byte-identical to the pre-theme build', () => {
    expect(CHART_THEME).toBe(CHART_THEME_DARK)
    expect(CHART_THEME_DARK.background).toBe('#121316')
    expect(CHART_THEME_DARK.text).toBe('#8f8c96')
    expect(CHART_THEME_DARK.grid).toBe('#1e1f24')
    expect(CHART_THEME_DARK.crosshair).toBe('#9a8ac6')
    expect(CHART_THEME_DARK.up).toBe('#5ca89d')
    expect(CHART_THEME_DARK.down).toBe('#c58b93')
  })

  it('selects the light chart colours for the light theme', () => {
    expect(chartThemeFor('dark')).toBe(CHART_THEME_DARK)
    expect(chartThemeFor('light')).toBe(CHART_THEME_LIGHT)
    expect(CHART_THEME_LIGHT.background).toBe('#eff1f5')
    expect(CHART_THEME_LIGHT.up).toBe('#2e7d6e')
    expect(CHART_THEME_LIGHT.down).toBe('#a9505c')
  })

  it('tracks the active theme for readers that cannot watch the store', () => {
    expect(activeChartTheme()).toBe(CHART_THEME_DARK)
    setActiveChartTheme('light')
    expect(activeChartTheme()).toBe(CHART_THEME_LIGHT)
    setActiveChartTheme('dark')
    expect(activeChartTheme()).toBe(CHART_THEME_DARK)
  })
})

function tokensOf(block: string): string[] {
  return [...block.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1] ?? '')
}

describe('style token completeness', () => {
  const css = readFileSync(join(process.cwd(), 'apps/web/src/styles.css'), 'utf8')

  it('defines every dark token in the light set too', () => {
    const darkBlock = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
    const lightBlock = /\[data-theme='light'\]\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
    const darkTokens = tokensOf(darkBlock)
    const lightTokens = tokensOf(lightBlock)
    expect(darkTokens.length).toBeGreaterThan(0)
    expect(lightTokens).toEqual(expect.arrayContaining(darkTokens))
    expect(new Set(lightTokens).size).toBe(lightTokens.length)
  })

  it('keeps the boot script key in step with the store key', () => {
    const html = readFileSync(join(process.cwd(), 'apps/web/index.html'), 'utf8')
    expect(html).toContain(APP_THEME_STORAGE_KEY)
    expect(html).toContain('dataset.theme')
  })
})
