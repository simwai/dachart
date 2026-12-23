// This store is the single source for the editor theme: the status-bar
// picker and the Settings panel both read and write here. The theme is a
// client preference, not account data, so it persists in localStorage and
// survives sign-out by design.
import { defineStore } from "pinia"
import { computed, ref } from "vue"

import {
  DEFAULT_EDITOR_THEME_ID,
  EDITOR_THEMES,
  editorThemeById,
  type EditorTheme,
} from "../pine/editor-themes"

const STORAGE_KEY = "dachart.settings.editorTheme"

function loadThemeId(): string {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (stored && EDITOR_THEMES.some((theme) => theme.id === stored)) {
      return stored
    }
  } catch {
    // Storage unavailable (private mode): fall through to the default.
  }
  return DEFAULT_EDITOR_THEME_ID
}

export const useSettingsStore = defineStore("settings", () => {
  const _editorThemeId = ref<string>(loadThemeId())

  const editorTheme = computed<EditorTheme>(() => editorThemeById(_editorThemeId.value))
  const editorThemeId = computed(() => _editorThemeId.value)

  function setEditorTheme(id: string): void {
    if (!EDITOR_THEMES.some((theme) => theme.id === id)) {
      return
    }
    _editorThemeId.value = id
    try {
      window.localStorage.setItem(STORAGE_KEY, id)
    } catch {
      // The choice still applies for this session.
    }
  }

  return { editorTheme, editorThemeId, setEditorTheme }
})
