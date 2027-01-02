// The route inventory is the API's contract with its clients: the
// decorator refactor moved every route from a definition file into a
// controller method, and this test pins the full inventory (method,
// path, auth, body limit) to the set the definition files declared, so
// a route can move but never silently appear, vanish or change its
// guard. The mount probes below pin the registrar behaviours the old
// route-discovery test covered: duplicate refusal, literal-before-
// parameter mounting, and the facade guard answering through the
// problem responder.

import { Hono } from 'hono'
import { ok, type Result } from 'super-result'
import { describe, expect, it } from 'vitest'

import { problemFromUnknown } from '../apps/server/src/http/errors.js'
import { controllers } from '../apps/server/src/api/controllers/index.js'
import { problemResponse } from '../apps/server/src/api/http-problem.js'
import { type HttpProblem } from '../apps/server/src/http/http-problem.js'
import { type RouteContext } from '../apps/server/src/api/route-context.interface.js'
import { type RouteRequest } from '../apps/server/src/api/route-request.interface.js'
import { Get } from '../apps/server/src/api/routing/get.js'
import { mountRoutes } from '../apps/server/src/api/routing/mount-routes.js'
import { type RouteMetadata } from '../apps/server/src/api/routing/route-metadata.interface.js'
import { type RouteMethod } from '../apps/server/src/api/routing/route-method.type.js'
import { scanControllers } from '../apps/server/src/api/routing/scan-controllers.js'

interface InventoryEntry {
  readonly method: RouteMethod
  readonly path: string
  readonly auth: RouteMetadata['auth']
  readonly bodyLimit?: number
}

const BASELINE_INVENTORY: readonly InventoryEntry[] = [
  { method: 'delete', path: '/api/v1/alerts/:id', auth: 'user' },
  { method: 'delete', path: '/api/v1/api-tokens/:id', auth: 'user' },
  { method: 'delete', path: '/api/v1/community/follows/:id', auth: 'user' },
  { method: 'delete', path: '/api/v1/community/publications/:id', auth: 'user' },
  { method: 'delete', path: '/api/v1/data-sources/:source/credential', auth: 'user' },
  { method: 'delete', path: '/api/v1/layouts/:id', auth: 'user' },
  { method: 'delete', path: '/api/v1/layouts/:id/shares/:shareId', auth: 'user' },
  { method: 'delete', path: '/api/v1/mcp/scripts/:id', auth: 'caller' },
  { method: 'delete', path: '/api/v1/param-sets/sets/:id', auth: 'user' },
  { method: 'delete', path: '/api/v1/results/:id', auth: 'user' },
  { method: 'delete', path: '/api/v1/script-alerts/:id', auth: 'user' },
  { method: 'delete', path: '/api/v1/scripts/:id', auth: 'user' },
  { method: 'delete', path: '/api/v1/scripts/:id/grants/:grantId', auth: 'user' },
  { method: 'delete', path: '/api/v1/watchlist/:id', auth: 'user' },
  { method: 'get', path: '/api/v1/alerts', auth: 'caller' },
  { method: 'get', path: '/api/v1/alerts/:id/triggers', auth: 'caller' },
  { method: 'get', path: '/api/v1/api-tokens', auth: 'user' },
  { method: 'get', path: '/api/v1/auth/me', auth: 'user' },
  { method: 'get', path: '/api/v1/candles/crypto', auth: 'public' },
  { method: 'get', path: '/api/v1/candles/stock', auth: 'public' },
  { method: 'get', path: '/api/v1/community/authors/:id', auth: 'public' },
  { method: 'get', path: '/api/v1/community/feed', auth: 'public' },
  { method: 'get', path: '/api/v1/community/follows', auth: 'user' },
  { method: 'get', path: '/api/v1/community/picks', auth: 'public' },
  { method: 'get', path: '/api/v1/community/publications/:id', auth: 'public' },
  { method: 'get', path: '/api/v1/community/publications/:id/comments', auth: 'public' },
  { method: 'get', path: '/api/v1/community/publications/by-script/:scriptId', auth: 'user' },
  { method: 'get', path: '/api/v1/community/reports', auth: 'user' },
  { method: 'get', path: '/api/v1/community/search', auth: 'public' },
  { method: 'get', path: '/api/v1/community/sitemap.xml', auth: 'public' },
  { method: 'get', path: '/api/v1/data-sources', auth: 'user' },
  { method: 'get', path: '/api/v1/feedback', auth: 'user' },
  { method: 'get', path: '/api/v1/fundamentals/stock', auth: 'public' },
  { method: 'get', path: '/api/v1/fundamentals/stock-ownership', auth: 'public' },
  { method: 'get', path: '/api/v1/fundamentals/stock-score', auth: 'public' },
  { method: 'get', path: '/api/v1/funding/crypto', auth: 'public' },
  { method: 'get', path: '/api/v1/health', auth: 'public' },
  { method: 'get', path: '/api/v1/layouts', auth: 'caller' },
  { method: 'get', path: '/api/v1/layouts/:id/drawings', auth: 'caller' },
  { method: 'get', path: '/api/v1/layouts/:id/shares', auth: 'user' },
  { method: 'get', path: '/api/v1/mcp/layouts', auth: 'caller' },
  { method: 'get', path: '/api/v1/mcp/layouts/:id', auth: 'caller' },
  { method: 'get', path: '/api/v1/param-sets', auth: 'user' },
  { method: 'get', path: '/api/v1/param-sets/community-best', auth: 'public' },
  { method: 'get', path: '/api/v1/pending-view', auth: 'user' },
  { method: 'get', path: '/api/v1/results', auth: 'caller' },
  { method: 'get', path: '/api/v1/results/:id', auth: 'caller' },
  { method: 'get', path: '/api/v1/roadmap', auth: 'public' },
  { method: 'get', path: '/api/v1/script-alerts', auth: 'caller' },
  { method: 'get', path: '/api/v1/script-alerts/:id/triggers', auth: 'caller' },
  { method: 'get', path: '/api/v1/script-alerts/conditions', auth: 'user' },
  { method: 'get', path: '/api/v1/scripts', auth: 'caller' },
  { method: 'get', path: '/api/v1/scripts/:id', auth: 'user' },
  { method: 'get', path: '/api/v1/scripts/:id/access', auth: 'caller' },
  { method: 'get', path: '/api/v1/scripts/:id/grants', auth: 'user' },
  { method: 'get', path: '/api/v1/series-plots', auth: 'caller' },
  { method: 'get', path: '/api/v1/series-plots/:id', auth: 'caller' },
  { method: 'get', path: '/api/v1/shares/:token', auth: 'public' },
  { method: 'get', path: '/api/v1/shares/:token/candles', auth: 'public' },
  { method: 'get', path: '/api/v1/symbols/search', auth: 'public' },
  { method: 'get', path: '/api/v1/watchlist', auth: 'caller' },
  { method: 'patch', path: '/api/v1/alerts/:id', auth: 'user' },
  { method: 'patch', path: '/api/v1/auth/me', auth: 'user', bodyLimit: 16384 },
  { method: 'patch', path: '/api/v1/community/publications/:id', auth: 'user', bodyLimit: 65536 },
  { method: 'patch', path: '/api/v1/param-sets/sets/:id', auth: 'user', bodyLimit: 262144 },
  { method: 'patch', path: '/api/v1/script-alerts/:id', auth: 'user' },
  { method: 'post', path: '/api/v1/alerts', auth: 'user' },
  { method: 'post', path: '/api/v1/api-tokens', auth: 'user' },
  { method: 'post', path: '/api/v1/auth/login', auth: 'public' },
  { method: 'post', path: '/api/v1/auth/logout', auth: 'public' },
  { method: 'post', path: '/api/v1/auth/password-reset/confirm', auth: 'public' },
  { method: 'post', path: '/api/v1/auth/password-reset/request', auth: 'public' },
  { method: 'post', path: '/api/v1/auth/refresh', auth: 'public' },
  { method: 'post', path: '/api/v1/auth/register', auth: 'public' },
  { method: 'post', path: '/api/v1/community/follows', auth: 'user', bodyLimit: 4096 },
  { method: 'post', path: '/api/v1/community/publications', auth: 'user', bodyLimit: 65536 },
  { method: 'post', path: '/api/v1/community/publications/:id/boost', auth: 'user' },
  {
    method: 'post',
    path: '/api/v1/community/publications/:id/comments',
    auth: 'user',
    bodyLimit: 16384,
  },
  { method: 'post', path: '/api/v1/community/publications/:id/hide', auth: 'user' },
  {
    method: 'post',
    path: '/api/v1/community/publications/:id/reports',
    auth: 'user',
    bodyLimit: 4096,
  },
  { method: 'post', path: '/api/v1/community/publications/:id/unhide', auth: 'user' },
  {
    method: 'post',
    path: '/api/v1/community/publications/:id/updates',
    auth: 'user',
    bodyLimit: 1100000,
  },
  { method: 'post', path: '/api/v1/data-sources/:source/test', auth: 'user' },
  { method: 'post', path: '/api/v1/feedback', auth: 'public' },
  { method: 'post', path: '/api/v1/layouts', auth: 'user', bodyLimit: 4327680 },
  { method: 'post', path: '/api/v1/layouts/:id/shares', auth: 'user' },
  { method: 'post', path: '/api/v1/mcp/drawings', auth: 'caller', bodyLimit: 524288 },
  { method: 'post', path: '/api/v1/mcp/layout-pane-symbol', auth: 'caller' },
  { method: 'post', path: '/api/v1/mcp/layout-studies', auth: 'caller' },
  { method: 'post', path: '/api/v1/mcp/layout-studies/remove', auth: 'caller' },
  { method: 'post', path: '/api/v1/mcp/layouts', auth: 'caller' },
  { method: 'post', path: '/api/v1/mcp/open-chart', auth: 'caller' },
  { method: 'post', path: '/api/v1/mcp/scripts', auth: 'caller', bodyLimit: 1065536 },
  { method: 'post', path: '/api/v1/mcp/watchlist', auth: 'caller' },
  { method: 'post', path: '/api/v1/param-sets/runs', auth: 'user', bodyLimit: 262144 },
  { method: 'post', path: '/api/v1/param-sets/sets', auth: 'user', bodyLimit: 262144 },
  { method: 'post', path: '/api/v1/pending-view/consume', auth: 'user' },
  { method: 'post', path: '/api/v1/results', auth: 'caller', bodyLimit: 8388608 },
  { method: 'post', path: '/api/v1/roadmap/votes', auth: 'public' },
  { method: 'post', path: '/api/v1/script-alerts', auth: 'user' },
  { method: 'post', path: '/api/v1/scripts', auth: 'user', bodyLimit: 1065536 },
  { method: 'post', path: '/api/v1/scripts/:id/grants', auth: 'user' },
  { method: 'post', path: '/api/v1/series-plots', auth: 'caller', bodyLimit: 8388608 },
  { method: 'post', path: '/api/v1/watchlist', auth: 'user' },
  { method: 'put', path: '/api/v1/data-sources/:source/credential', auth: 'user' },
  { method: 'put', path: '/api/v1/layouts/:id', auth: 'user', bodyLimit: 4327680 },
  { method: 'put', path: '/api/v1/layouts/:id/drawings', auth: 'user', bodyLimit: 524288 },
  { method: 'put', path: '/api/v1/layouts/:id/share-snapshot', auth: 'user', bodyLimit: 16777216 },
  { method: 'put', path: '/api/v1/scripts/:id', auth: 'user', bodyLimit: 1065536 },
]

function inventoryOf(entries: ReadonlyArray<{ metadata: RouteMetadata }>): InventoryEntry[] {
  return entries
    .map((entry) => ({
      method: entry.metadata.method,
      path: entry.metadata.path,
      auth: entry.metadata.auth,
      ...(entry.metadata.bodyLimit === undefined ? {} : { bodyLimit: entry.metadata.bodyLimit }),
    }))
    .sort((a, b) => `${a.method} ${a.path}`.localeCompare(`${b.method} ${b.path}`))
}

describe('route inventory', () => {
  it('the decorator-scanned inventory equals the pre-refactor baseline', () => {
    expect(inventoryOf(scanControllers(controllers))).toEqual(
      [...BASELINE_INVENTORY].sort((a, b) =>
        `${a.method} ${a.path}`.localeCompare(`${b.method} ${b.path}`),
      ),
    )
  })
})

class DuplicateProbeController {
  @Get('/api/v1/health', { auth: 'public' })
  health(): Result<Response, never> {
    return ok(new Response('ok'))
  }
}

class OrderProbeController {
  @Get('/probe/:id', { auth: 'public' })
  byId(): Result<Response, never> {
    return ok(new Response('by-id'))
  }

  @Get('/probe/conditions', { auth: 'public' })
  conditions(): Result<Response, never> {
    return ok(new Response('conditions'))
  }
}

class GuardProbeController {
  @Get('/guarded', { auth: 'user' })
  async guarded(_ctx: RouteContext, route: RouteRequest): Promise<Result<unknown, HttpProblem>> {
    const userId = await route.userId()
    if (!userId.ok) {
      return userId
    }
    return ok(new Response('never reached'))
  }
}

let constructions = 0

class LazyProbeController {
  constructor() {
    constructions += 1
  }

  @Get('/lazy', { auth: 'public' })
  lazy(): Result<Response, never> {
    return ok(new Response('lazy'))
  }
}

describe('route mounting', () => {
  it('mountRoutes refuses a duplicate (method, path) pair', () => {
    expect(() => {
      mountRoutes(new Hono(), {} as never, [DuplicateProbeController, DuplicateProbeController])
    }).toThrow('Duplicate route definition')
  })

  it('the mounter mounts a literal segment before a parameter segment', async () => {
    const app = new Hono()
    mountRoutes(app, {} as never, [OrderProbeController])
    const response = await app.request('/probe/conditions')
    expect(await response.text()).toBe('conditions')
  })

  it("the facade guard answers through the mounter's problem responder", async () => {
    const app = new Hono()
    app.onError((error, c) => problemResponse(c, problemFromUnknown(error, c.req.path)))
    mountRoutes(app, { deps: { jwtSecret: 'test-secret' } } as never, [GuardProbeController])
    const response = await app.request('/guarded')
    expect(response.status).toBe(401)
  })

  it('controllers are instantiated lazily, on first request, and then cached', async () => {
    constructions = 0
    const app = new Hono()
    mountRoutes(app, {} as never, [LazyProbeController])
    expect(constructions).toBe(0)
    const first = await app.request('/lazy')
    expect(await first.text()).toBe('lazy')
    expect(constructions).toBe(1)
    const second = await app.request('/lazy')
    expect(await second.text()).toBe('lazy')
    expect(constructions).toBe(1)
  })
})
