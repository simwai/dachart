// The web client's API base: callers pass resource paths only, the
// client composes them with the default same-origin base, and a
// build that sets VITE_API_BASE replaces that base wholesale.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import type * as HttpClientModule from '../apps/web/src/api/http-client.js'

const responseSchema = z.object({ ok: z.literal(true) })

function stubFetch(): string[] {
  const urls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url)
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  })
  return urls
}

// The base is read when the module loads, so each case re-imports it
// under the environment it means to pin.
async function loadGetJson(): Promise<HttpClientModule['getJson']> {
  vi.resetModules()
  const client = await import('../apps/web/src/api/http-client.js')
  return client.getJson
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('http-client api base', () => {
  it('prepends the default /api/v1 base to resource paths', async () => {
    const urls = stubFetch()
    const getJson = await loadGetJson()
    const result = await getJson('/alerts', responseSchema)
    expect(result.ok).toBe(true)
    expect(urls).toEqual(['/api/v1/alerts'])
  })

  it('composes against VITE_API_BASE when the build sets one', async () => {
    vi.stubEnv('VITE_API_BASE', 'https://api.example.com/api/v1/')
    const urls = stubFetch()
    const getJson = await loadGetJson()
    const result = await getJson('/alerts', responseSchema)
    expect(result.ok).toBe(true)
    expect(urls).toEqual(['https://api.example.com/api/v1/alerts'])
  })
})
