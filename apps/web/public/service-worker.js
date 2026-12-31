// DaChart shell cache. Only the static app shell is ever cached: every
// /api/ request and all market-data traffic goes straight to the network,
// because a cached price or API response would be a wrong price.
const CACHE_NAME = 'dachart-shell-v1'
const SHELL_URLS = [
  '/app/',
  '/app/manifest.webmanifest',
  '/app/favicon.svg',
  '/app/icons/icon-192.png',
  '/app/icons/icon-512.png',
  '/app/icons/icon-maskable-512.png',
  '/app/icons/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  // No skipWaiting on purpose: a new worker waits until the next reload,
  // so a release never swaps the code under a live charting session.
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_URLS))
      .catch(() => undefined),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      ),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  // Navigations are network-first: the HTML names the hashed bundles of
  // the current release, so fetching it fresh is what picks a release up.
  // The cached copy only answers when the network is gone.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          void caches.open(CACHE_NAME).then((cache) => cache.put('/app/', copy))
          return response
        })
        .catch(async () => {
          const cached = await caches.match('/app/')
          return cached ?? Response.error()
        }),
    )
    return
  }

  // Hashed bundles and icons are immutable per release, so cache-first is
  // safe for them and only for them.
  if (url.pathname.startsWith('/app/')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            const copy = response.clone()
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
            return response
          }),
      ),
    )
  }
})
