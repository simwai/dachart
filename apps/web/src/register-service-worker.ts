import { from } from 'super-result'

import { logger } from './logger'

// Registration is production-only: in dev the worker would cache the Vite
// module graph and fight HMR. Its scope follows the build base, so the
// worker only ever governs the /app/ subtree it is served from.
export async function registerServiceWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const base = import.meta.env.BASE_URL
  const result = await from(
    navigator.serviceWorker.register(`${base}service-worker.js`, { scope: base }),
  )
  if (!result.ok) {
    // A failed registration only loses offline shell caching; the app
    // itself runs unchanged, so this stays a warning, not an error path.
    logger.warn('DaChart service worker registration failed', result.error)
  }
}
