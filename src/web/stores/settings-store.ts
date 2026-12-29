// This store is the single source for the editor theme and the UI
// language: the status-bar picker and the Settings panel both read and
// write here. Both are client preferences, not account data, so they
// persist in localStorage and survive sign-out by design.
import { defineStore } from "pinia"
import { from } from "super-result"
import { computed, ref } from "vue"
import { z } from "zod"

import { activeLocale, isAppLocale, setActiveLocale, type AppLocale } from "../i18n"
import {
  DEFAULT_EDITOR_THEME_ID,
  EDITOR_THEMES,
  editorThemeById,
  type EditorTheme,
} from "../pine/editor-themes"

const STORAGE_KEY = "dachart.settings.editorTheme"

const editorThemeIdSchema = z.enum(EDITOR_THEMES.map((theme) => theme.id))

const languageSchema = z.enum(["en", "de"])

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

export const useSettingsStore = defineStore("settings", () => {
  const _editorThemeId = ref<string>(loadThemeId())
  // The i18n module resolved the initial locale at boot (stored choice
  // or browser language); the store mirrors it so the Settings sheet
  // binds to the same value the translator renders with.
  const _language = ref<AppLocale>(activeLocale())

  const editorTheme = computed<EditorTheme>(() => editorThemeById(_editorThemeId.value))
  const editorThemeId = computed(() => _editorThemeId.value)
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

  return { editorTheme, editorThemeId, setEditorTheme, language, setLanguage }
})
