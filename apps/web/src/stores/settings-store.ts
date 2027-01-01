// This store is the single source for the editor theme, the docked
// editor's height, the UI language and the data tables' row density:
// the status-bar picker and the Settings panel both read and write
// here. All are client preferences, not account data, so they persist
// in localStorage and survive sign-out by design.
import { defineStore } from 'pinia'
import { from } from 'super-result'
import { computed, ref } from 'vue'
import { z } from 'zod'

import { ANALYTICS_EVENT, trackAnalyticsEvent } from '../analytics'
import { activeLocale, isAppLocale, setActiveLocale, type AppLocale } from '../i18n'
import {
  clampEditorDockHeightPx,
  EDITOR_DOCK_DEFAULT_HEIGHT_PX,
  EDITOR_DOCK_MAX_HEIGHT_PX,
  EDITOR_DOCK_MIN_HEIGHT_PX,
} from '../pine/editor-dock-height'
import { DEFAULT_EDITOR_THEME_ID, EDITOR_THEMES, editorThemeById } from '../pine/editor-themes'
import { type EditorTheme } from '../pine/editor-theme.js'
import { DEFAULT_OPTIMISER_VIEW, OPTIMISER_VIEWS, type OptimiserView } from '../optimiser-view'
import { DEFAULT_TABLE_DENSITY, TABLE_DENSITIES, type TableDensity } from '../table-density'

const STORAGE_KEY = 'dachart.settings.editorTheme'
const EDITOR_DOCK_HEIGHT_STORAGE_KEY = 'dachart.settings.editorDockHeight'
const TABLE_DENSITY_STORAGE_KEY = 'dachart.settings.tableDensity'
const OPTIMISER_VIEW_STORAGE_KEY = 'dachart.settings.optimiserView'

const editorThemeIdSchema = z.enum(EDITOR_THEMES.map((theme) => theme.id))

const tableDensitySchema = z.enum(TABLE_DENSITIES)

const optimiserViewSchema = z.enum(OPTIMISER_VIEWS)

const languageSchema = z.enum(['en', 'de'])

const editorDockHeightSchema = z
  .number()
  .int()
  .min(EDITOR_DOCK_MIN_HEIGHT_PX)
  .max(EDITOR_DOCK_MAX_HEIGHT_PX)

function loadThemeId(): string {
  // Storage unavailable (private mode): fall through to the default.
  const stored = from(() => window.localStorage.getItem(STORAGE_KEY))
  if (stored.ok) {
    const parsed = editorThemeIdSchema.safeParse(stored.value)
    if (parsed.success) {
      return parsed.data
    }
  }
  return DEFAULT_EDITOR_THEME_ID
}

function loadEditorDockHeightPx(): number {
  // Storage unavailable (private mode): fall through to the default.
  const stored = from(() => window.localStorage.getItem(EDITOR_DOCK_HEIGHT_STORAGE_KEY))
  if (stored.ok) {
    const parsed = from((): unknown => JSON.parse(stored.value ?? ''))
    if (parsed.ok) {
      const height = editorDockHeightSchema.safeParse(parsed.value)
      if (height.success) {
        return height.data
      }
    }
  }
  return EDITOR_DOCK_DEFAULT_HEIGHT_PX
}

function loadTableDensity(): TableDensity {
  // Storage unavailable (private mode): fall through to the default.
  const stored = from(() => window.localStorage.getItem(TABLE_DENSITY_STORAGE_KEY))
  if (stored.ok) {
    const parsed = tableDensitySchema.safeParse(stored.value)
    if (parsed.success) {
      return parsed.data
    }
  }
  return DEFAULT_TABLE_DENSITY
}

function loadOptimiserView(): OptimiserView {
  // Storage unavailable (private mode): fall through to the default.
  const stored = from(() => window.localStorage.getItem(OPTIMISER_VIEW_STORAGE_KEY))
  if (stored.ok) {
    const parsed = optimiserViewSchema.safeParse(stored.value)
    if (parsed.success) {
      return parsed.data
    }
  }
  return DEFAULT_OPTIMISER_VIEW
}

export const useSettingsStore = defineStore('settings', () => {
  const _editorThemeId = ref<string>(loadThemeId())
  const _editorDockHeightPx = ref<number>(loadEditorDockHeightPx())
  const _tableDensity = ref<TableDensity>(loadTableDensity())
  const _optimiserView = ref<OptimiserView>(loadOptimiserView())
  // The i18n module resolved the initial locale at boot (stored choice
  // or browser language); the store mirrors it so the Settings sheet
  // binds to the same value the translator renders with.
  const _language = ref<AppLocale>(activeLocale())

  const editorTheme = computed<EditorTheme>(() => editorThemeById(_editorThemeId.value))
  const editorThemeId = computed(() => _editorThemeId.value)
  const editorDockHeightPx = computed(() => _editorDockHeightPx.value)
  const tableDensity = computed(() => _tableDensity.value)
  const optimiserView = computed(() => _optimiserView.value)
  const language = computed(() => _language.value)

  function setEditorTheme(id: string): void {
    if (!EDITOR_THEMES.some((theme) => theme.id === id)) {
      return
    }
    _editorThemeId.value = id
    // The choice still applies for this session.
    void from(() => {
      window.localStorage.setItem(STORAGE_KEY, id)
    })
  }

  function setEditorDockHeightPx(px: number): void {
    _editorDockHeightPx.value = clampEditorDockHeightPx(px)
    // The choice still applies for this session.
    void from(() => {
      window.localStorage.setItem(
        EDITOR_DOCK_HEIGHT_STORAGE_KEY,
        JSON.stringify(_editorDockHeightPx.value),
      )
    })
  }

  function setTableDensity(value: string): void {
    const parsed = tableDensitySchema.safeParse(value)
    if (!parsed.success || parsed.data === _tableDensity.value) {
      return
    }
    _tableDensity.value = parsed.data
    // The choice still applies for this session.
    void from(() => {
      window.localStorage.setItem(TABLE_DENSITY_STORAGE_KEY, parsed.data)
    })
    // The density is a deliberate reading-mode choice; the event is
    // the only signal that anyone ever leaves the default.
    trackAnalyticsEvent(ANALYTICS_EVENT.densityChanged, { density: parsed.data })
  }

  function setOptimiserView(value: string): void {
    const parsed = optimiserViewSchema.safeParse(value)
    if (!parsed.success || parsed.data === _optimiserView.value) {
      return
    }
    _optimiserView.value = parsed.data
    // The choice still applies for this session.
    void from(() => {
      window.localStorage.setItem(OPTIMISER_VIEW_STORAGE_KEY, parsed.data)
    })
    trackAnalyticsEvent(ANALYTICS_EVENT.optimiserViewChanged, { view: parsed.data })
  }

  function setLanguage(value: string): void {
    const parsed = languageSchema.safeParse(value)
    if (!parsed.success || !isAppLocale(parsed.data)) {
      return
    }
    _language.value = parsed.data
    // setActiveLocale persists to the same localStorage key the i18n
    // module reads at boot, so a reload keeps the choice.
    setActiveLocale(parsed.data)
  }

  return {
    editorTheme,
    editorThemeId,
    setEditorTheme,
    editorDockHeightPx,
    setEditorDockHeightPx,
    tableDensity,
    setTableDensity,
    optimiserView,
    setOptimiserView,
    language,
    setLanguage,
  }
})
