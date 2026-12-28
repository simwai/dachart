// This store is the single source for the editor theme: the status-bar
// picker and the Settings panel both read and write here. The theme is a
// client preference, not account data, so it persists in localStorage and
// survives sign-out by design.
import { defineStore } from "pinia"
import { from } from "super-result"
import { computed, ref } from "vue"
import { z } from "zod"

import {
  DEFAULT_EDITOR_THEME_ID,
  EDITOR_THEMES,
  editorThemeById,
  type EditorTheme,
} from "../pine/editor-themes"

const STORAGE_KEY = "dachart.settings.editorTheme"

const editorThemeIdSchema = z.enum(EDITOR_THEMES.map((theme) => theme.id))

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

  const editorTheme = computed<EditorTheme>(() => editorThemeById(_editorThemeId.value))
  const editorThemeId = computed(() => _editorThemeId.value)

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

  return { editorTheme, editorThemeId, setEditorTheme }
})
