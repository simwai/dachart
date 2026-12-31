import { readdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

import { Hono } from "hono"
import { describe, expect, it } from "vitest"

import { ok } from "super-result"

import { problemFromUnknown } from "../apps/server/src/errors.js"
import { problemResponse } from "../apps/server/src/api/http-problem.js"
import { registerRoutes } from "../apps/server/src/api/register-routes.js"
import { type RouteDefinition } from "../apps/server/src/api/route-definition.js"
import { routes } from "../apps/server/src/api/routes/index.js"

const apiDir = join(dirname(fileURLToPath(import.meta.url)), "..", "apps", "server", "src", "api")
const routesDir = join(apiDir, "routes")

async function routeFilesOnDisk(): Promise<RouteDefinition[]> {
  const files = readdirSync(routesDir)
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .sort()
  const definitions: RouteDefinition[] = []
  for (const file of files) {
    const module = (await import(pathToFileURL(join(routesDir, file)).href)) as {
      default: RouteDefinition
    }
    definitions.push(module.default)
  }
  return definitions
}

function pairOf(definition: RouteDefinition): string {
  return `${definition.method} ${definition.path}`
}

describe("route discovery", () => {
  it("the generated index matches the route files on disk", async () => {
    const onDisk = await routeFilesOnDisk()
    expect(routes.map(pairOf).sort()).toEqual(onDisk.map(pairOf).sort())
  })

  it("registerRoutes refuses a duplicate (method, path) pair", () => {
    const definition: RouteDefinition = {
      method: "get",
      path: "/api/v1/health",
      auth: "public",
      handler: () => ok(new Response("ok")),
    }
    expect(() => registerRoutes(new Hono(), {} as never, [definition, definition])).toThrow(
      "Duplicate route definition",
    )
  })

  it("the registrar mounts a literal segment before a parameter segment", async () => {
    const app = new Hono()
    const definitions: RouteDefinition[] = [
      {
        method: "get",
        path: "/probe/:id",
        auth: "public",
        handler: () => ok(new Response("by-id")),
      },
      {
        method: "get",
        path: "/probe/conditions",
        auth: "public",
        handler: () => ok(new Response("conditions")),
      },
    ]
    registerRoutes(app, {} as never, definitions)
    const response = await app.request("/probe/conditions")
    expect(await response.text()).toBe("conditions")
  })

  it("the facade guard answers through the registrar's problem responder", async () => {
    const app = new Hono()
    app.onError((error, c) => problemResponse(c, problemFromUnknown(error, c.req.path)))
    registerRoutes(app, { deps: { jwtSecret: "test-secret" } } as never, [
      {
        method: "get",
        path: "/guarded",
        auth: "user",
        handler: async (_ctx, route) => {
          const userId = await route.userId()
          if (!userId.ok) {
            return userId
          }
          return ok(new Response("never reached"))
        },
      },
    ])
    const response = await app.request("/guarded")
    expect(response.status).toBe(401)
  })
})

// The full (method, path) inventory of the API as it stood before the
// one-file-per-endpoint migration. Every HS step must leave this set
// unchanged: routes may move between http-server.ts and route files,
// never appear or vanish.
const BASELINE_ROUTES: readonly string[] = [
  "delete /api/v1/alerts/:id",
  "delete /api/v1/api-tokens/:id",
  "delete /api/v1/layouts/:id",
  "delete /api/v1/layouts/:id/shares/:shareId",
  "delete /api/v1/mcp/scripts/:id",
  "delete /api/v1/results/:id",
  "delete /api/v1/script-alerts/:id",
  "delete /api/v1/scripts/:id",
  "delete /api/v1/scripts/:id/grants/:grantId",
  "delete /api/v1/watchlist/:id",
  "get /api/v1/alerts",
  "get /api/v1/alerts/:id/triggers",
  "get /api/v1/api-tokens",
  "get /api/v1/auth/me",
  "get /api/v1/candles/crypto",
  "get /api/v1/candles/stock",
  "get /api/v1/feedback",
  "get /api/v1/fundamentals/stock",
  "get /api/v1/fundamentals/stock-ownership",
  "get /api/v1/fundamentals/stock-score",
  "get /api/v1/funding/crypto",
  "get /api/v1/health",
  "get /api/v1/layouts",
  "get /api/v1/layouts/:id/drawings",
  "get /api/v1/layouts/:id/shares",
  "get /api/v1/mcp/layouts",
  "get /api/v1/mcp/layouts/:id",
  "get /api/v1/pending-view",
  "get /api/v1/results",
  "get /api/v1/results/:id",
  "get /api/v1/roadmap",
  "get /api/v1/script-alerts",
  "get /api/v1/script-alerts/:id/triggers",
  "get /api/v1/script-alerts/conditions",
  "get /api/v1/scripts",
  "get /api/v1/scripts/:id/access",
  "get /api/v1/scripts/:id/grants",
  "get /api/v1/series-plots",
  "get /api/v1/series-plots/:id",
  "get /api/v1/shares/:token",
  "get /api/v1/shares/:token/candles",
  "get /api/v1/symbols/search",
  "get /api/v1/watchlist",
  "patch /api/v1/alerts/:id",
  "patch /api/v1/script-alerts/:id",
  "post /api/v1/alerts",
  "post /api/v1/api-tokens",
  "post /api/v1/auth/login",
  "post /api/v1/auth/logout",
  "post /api/v1/auth/password-reset/confirm",
  "post /api/v1/auth/password-reset/request",
  "post /api/v1/auth/refresh",
  "post /api/v1/auth/register",
  "post /api/v1/feedback",
  "post /api/v1/layouts",
  "post /api/v1/layouts/:id/shares",
  "post /api/v1/mcp/drawings",
  "post /api/v1/mcp/layout-pane-symbol",
  "post /api/v1/mcp/layout-studies",
  "post /api/v1/mcp/layout-studies/remove",
  "post /api/v1/mcp/layouts",
  "post /api/v1/mcp/open-chart",
  "post /api/v1/mcp/scripts",
  "post /api/v1/mcp/watchlist",
  "post /api/v1/pending-view/consume",
  "post /api/v1/results",
  "post /api/v1/roadmap/votes",
  "post /api/v1/script-alerts",
  "post /api/v1/scripts",
  "post /api/v1/scripts/:id/grants",
  "post /api/v1/series-plots",
  "post /api/v1/watchlist",
  "put /api/v1/layouts/:id",
  "put /api/v1/layouts/:id/drawings",
  "put /api/v1/layouts/:id/share-snapshot",
  "put /api/v1/scripts/:id",
]

describe("route inventory", () => {
  it("inline routes plus route files still mount the baseline set", async () => {
    const source = readFileSync(join(apiDir, "http-server.ts"), "utf8")
    const inline = [...source.matchAll(/app\.(get|post|put|patch|delete)\("([^"]+)"/g)].map(
      (match) => `${match[1]} ${match[2]}`,
    )
    const onDisk = await routeFilesOnDisk()
    const all = [...inline, ...onDisk.map(pairOf)].sort()
    expect(all).toEqual([...BASELINE_ROUTES].sort())
  })
})
