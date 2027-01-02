import type * as AnalyticsModule from '../apps/web/src/analytics.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The operator's own usage must never reach Umami (he is the app's
// heaviest user and drowned the real visitors' signal), a normal
// session must keep counting, and staging events must never land in
// the production property. These tests pin all three behaviours of
// the analytics wrapper against a fake tracker.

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
}

interface FakeTag {
  getAttribute: (name: string) => string | null
}

function fakeTag(websiteId: string): FakeTag {
  return {
    getAttribute: (name: string) =>
      name === 'data-website-id' ? websiteId : name === 'data-host-url' ? '/assets' : null,
  }
}

const PROD_ID = '7c897215-dc37-4a11-a384-149e29865b21'
const STAGING_ID = 'f69dd7bf-eb30-4138-a8c2-5af887ce9f9f'

interface FakeScript {
  async: boolean
  src: string
  attrs: Map<string, string>
  setAttribute: (name: string, value: string) => void
}

interface Harness {
  storage: FakeStorage
  track: ReturnType<typeof vi.fn>
  appended: FakeScript[]
  load: () => Promise<{
    ANALYTICS_EVENT: AnalyticsModule['ANALYTICS_EVENT']
    trackAnalyticsEvent: AnalyticsModule['trackAnalyticsEvent']
  }>
}

function setup(options: {
  hostname: string
  tagId: string
  preset?: Record<string, string>
}): Harness {
  const storage = new FakeStorage()
  for (const [key, value] of Object.entries(options.preset ?? {})) {
    storage.setItem(key, value)
  }
  const track = vi.fn()
  const appended: Harness['appended'] = []
  const tag = fakeTag(options.tagId)

  vi.stubGlobal('window', {
    localStorage: storage,
    location: { hostname: options.hostname },
    umami: { track },
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
  })
  vi.stubGlobal('document', {
    querySelector: (selector: string) => (selector === 'script[data-website-id]' ? tag : null),
    createElement: (): FakeScript => {
      const element: FakeScript = {
        async: false,
        src: '',
        attrs: new Map<string, string>(),
        setAttribute: (name: string, value: string) => {
          element.attrs.set(name, value)
        },
      }
      appended.push(element)
      return element
    },
    head: {
      appendChild: () => undefined,
    },
  })

  return {
    storage,
    track,
    appended,
    load: async () => {
      vi.resetModules()
      return import('../apps/web/src/analytics.js')
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('analytics self-exclusion', () => {
  it('delivers events for a normal session', async () => {
    const h = setup({ hostname: 'dachart.investomatico.com', tagId: PROD_ID })
    const analytics = await h.load()

    analytics.trackAnalyticsEvent(analytics.ANALYTICS_EVENT.appOpened)

    expect(h.track).toHaveBeenCalledTimes(1)
    expect(h.track).toHaveBeenCalledWith('app_opened', undefined)
  })

  it('drops every event once the operator session raises the exclusion', async () => {
    const h = setup({ hostname: 'dachart.investomatico.com', tagId: PROD_ID })
    const analytics = await h.load()

    analytics.setAnalyticsExcluded(true)
    analytics.trackAnalyticsEvent(analytics.ANALYTICS_EVENT.appOpened)
    analytics.trackAnalyticsEvent(analytics.ANALYTICS_EVENT.backtestCompleted)

    expect(h.track).not.toHaveBeenCalled()
    expect(h.storage.getItem('dachart.analytics.excluded')).toBe('1')
    // Umami's own kill switch is raised too, so pageviews stop as well.
    expect(h.storage.getItem('umami.disabled')).toBe('1')
  })

  it('starts excluded on a device that persisted the flag earlier', async () => {
    const h = setup({
      hostname: 'dachart.investomatico.com',
      tagId: PROD_ID,
      preset: { 'dachart.analytics.excluded': '1' },
    })
    const analytics = await h.load()

    expect(analytics.isAnalyticsExcluded()).toBe(true)
    analytics.trackAnalyticsEvent(analytics.ANALYTICS_EVENT.appOpened)
    expect(h.track).not.toHaveBeenCalled()
  })

  it('respects a hand-set umami.disabled and never lowers it again', async () => {
    const h = setup({
      hostname: 'dachart.investomatico.com',
      tagId: PROD_ID,
      preset: { 'umami.disabled': '1' },
    })
    const analytics = await h.load()

    analytics.trackAnalyticsEvent(analytics.ANALYTICS_EVENT.appOpened)
    expect(h.track).not.toHaveBeenCalled()

    analytics.setAnalyticsExcluded(false)
    expect(h.storage.getItem('umami.disabled')).toBe('1')
  })

  it('counts again after the exclusion is lifted', async () => {
    const h = setup({ hostname: 'dachart.investomatico.com', tagId: PROD_ID })
    const analytics = await h.load()

    analytics.setAnalyticsExcluded(true)
    analytics.setAnalyticsExcluded(false)
    analytics.trackAnalyticsEvent(analytics.ANALYTICS_EVENT.appOpened)

    expect(h.track).toHaveBeenCalledTimes(1)
    expect(h.storage.getItem('umami.disabled')).toBeNull()
  })

  it('never throws into the caller when the window is only partly there', async () => {
    const h = setup({ hostname: 'dachart.investomatico.com', tagId: PROD_ID })
    // A store test's window stub may carry no location at all; the
    // staging guard must quietly disengage instead of throwing.
    const win = window as unknown as { location?: unknown }
    const saved = win.location
    delete win.location
    try {
      const analytics = await h.load()
      expect(() => {
        analytics.trackAnalyticsEvent(analytics.ANALYTICS_EVENT.appOpened)
      }).not.toThrow()
      expect(h.track).toHaveBeenCalledTimes(1)
    } finally {
      win.location = saved
    }
  })
})

describe('analytics staging guard', () => {
  it('drops events on a staging host that still carries the production id', async () => {
    const h = setup({ hostname: 'staging.dachart.investomatico.com', tagId: PROD_ID })
    const analytics = await h.load()

    analytics.trackAnalyticsEvent(analytics.ANALYTICS_EVENT.backtestCompleted)

    expect(h.track).not.toHaveBeenCalled()
  })

  it('delivers events on a staging host reporting to the staging property', async () => {
    const h = setup({ hostname: 'staging.dachart.investomatico.com', tagId: STAGING_ID })
    const analytics = await h.load()

    analytics.trackAnalyticsEvent(analytics.ANALYTICS_EVENT.backtestCompleted)

    expect(h.track).toHaveBeenCalledTimes(1)
  })
})

describe('analytics recorder loading', () => {
  it('injects the recorder for a normal session', async () => {
    const h = setup({ hostname: 'dachart.investomatico.com', tagId: PROD_ID })
    const analytics = await h.load()

    analytics.initAnalytics()

    expect(h.appended).toHaveLength(1)
    expect(h.appended[0]?.src).toBe('/assets/r.js')
    expect(h.appended[0]?.attrs.get('data-website-id')).toBe(PROD_ID)
  })

  it('never loads the recorder for an excluded session', async () => {
    const h = setup({
      hostname: 'dachart.investomatico.com',
      tagId: PROD_ID,
      preset: { 'dachart.analytics.excluded': '1' },
    })
    const analytics = await h.load()

    analytics.initAnalytics()

    expect(h.appended).toHaveLength(0)
  })
})
