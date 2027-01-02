import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const manifest = JSON.parse(
  readFileSync(new URL('../apps/web/public/manifest.webmanifest', import.meta.url), 'utf8'),
) as {
  name: string
  start_url: string
  scope: string
  display: string
  theme_color: string
  background_color: string
  icons: Array<{ sizes: string; purpose?: string }>
}
const serviceWorker = readFileSync(
  new URL('../apps/web/public/service-worker.js', import.meta.url),
  'utf8',
)
const indexHtml = readFileSync(new URL('../apps/web/index.html', import.meta.url), 'utf8')

describe('pwa manifest', () => {
  it('is scoped to the /app/ subtree as a standalone app', () => {
    expect(manifest.name).toBe('DaChart')
    expect(manifest.start_url).toBe('/app/')
    expect(manifest.scope).toBe('/app/')
    expect(manifest.display).toBe('standalone')
  })

  it('uses the app palette and ships installable icon sizes', () => {
    expect(manifest.theme_color).toBe('#0b0c0e')
    expect(manifest.background_color).toBe('#0b0c0e')
    const sizes = manifest.icons.map((icon) => icon.sizes)
    expect(sizes).toContain('192x192')
    expect(sizes).toContain('512x512')
    expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true)
  })
})

describe('pwa service worker', () => {
  it('never intercepts api traffic', () => {
    expect(serviceWorker).toContain("url.pathname.startsWith('/api/')")
  })

  it('waits for the next reload instead of swapping code mid-session', () => {
    expect(serviceWorker).not.toContain('skipWaiting(')
    expect(serviceWorker).not.toContain('clients.claim(')
  })
})

describe('pwa index.html wiring', () => {
  it('links the manifest and the ios install metadata', () => {
    expect(indexHtml).toContain('rel="manifest"')
    expect(indexHtml).toContain('rel="apple-touch-icon"')
    expect(indexHtml).toContain('name="apple-mobile-web-app-capable"')
  })
})
