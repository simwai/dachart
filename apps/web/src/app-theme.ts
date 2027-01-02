// The app's colour theme: the dark brand theme the app shipped with,
// and a light sibling added beside it. The choice is a client
// preference like the editor theme and the table density -- it
// persists in localStorage (see the settings store), applies to the
// document root as a data-theme attribute the styles.css token blocks
// key off, and defaults to dark on a first visit: the brand is the
// dark theme, so an OS-level prefers-color-scheme is deliberately
// never consulted.
import { type AppTheme } from './app-theme.type'

export const APP_THEMES: readonly AppTheme[] = ['dark', 'light']

export const DEFAULT_APP_THEME: AppTheme = 'dark'

export function isAppTheme(value: unknown): value is AppTheme {
  return value === 'dark' || value === 'light'
}

export function parseAppTheme(value: unknown): AppTheme | undefined {
  return isAppTheme(value) ? value : undefined
}

// The storage key the settings store persists under. The boot script
// in index.html reads the same key before first paint so a stored
// light choice never flashes dark; the boot script cannot import, so
// it spells the key out, and the app-theme test pins the two together.
export const APP_THEME_STORAGE_KEY = 'dachart.settings.appTheme'
