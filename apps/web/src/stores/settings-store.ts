// This store is the single source for the editor theme, the docked
// editor's height and the UI language: the status-bar picker and the
// Settings panel both read and write here. All are client
// preferences, not account data, so they persist in localStorage and
// survive sign-out by design.
import { defineStore } from 'pinia'
import { from } from 'super-result'
import { computed, ref } from 'vue'
import { z } from 'zod'

import { activeLocale, isAppLocale, setActiveLocale, type AppLocale } from '../i18n'
import {
  clampEditorDockHeightPx,
  EDITOR_DOCK_DEFAULT_HEIGHT_PX,
  EDITOR_DOCK_MAX_HEIGHT_PX,
  EDITOR_DOCK_MIN_HEIGHT_PX,
} from '../pine/editor-dock-height'
import { DEFAULT_EDITOR_THEME_ID, EDITOR_THEMES, editorThemeById } from '../pine/editor-themes'
import { type EditorTheme } from '../pine/editor-theme.js'

const STORAGE_KEY = 'dachart.settings.editorTheme'
const EDITOR_DOCK_HEIGHT_STORAGE_KEY = 'dachart.settings.editorDockHeight'

const editorThemeIdSchema = z.enum(EDITOR_THEMES.map((theme) => theme.id))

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

export const useSettingsStore = defineStore('settings', () => {
  const _editorThemeId = ref<string>(loadThemeId())
  const _editorDockHeightPx = ref<number>(loadEditorDockHeightPx())
  // The i18n module resolved the initial locale at boot (stored choice
  // or browser language); the store mirrors it so the Settings sheet
  // binds to the same value the translator renders with.
  const _language = ref<AppLocale>(activeLocale())

  const editorTheme = computed<EditorTheme>(() => editorThemeById(_editorThemeId.value))
  const editorThemeId = computed(() => _editorThemeId.value)
  const editorDockHeightPx = computed(() => _editorDockHeightPx.value)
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
    language,
    setLanguage,
  }
})
