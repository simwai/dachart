import type { Context, Hono } from "hono"
import type { Result } from "super-result"

import { type HttpProblem } from "../http-problem.js"
import { clientKey, optionalUserId, requireCaller, requireUserId } from "./auth-guards.js"
import { type CallerIdentity } from "./caller-identity.js"
import { resultResponse } from "./http-problem.js"
import { MAX_BODY_BYTES, readJsonBody, readPageRequest, readPathId } from "./request-readers.js"
import type { RouteContext } from "./route-context.js"
import { type ApiDependencies } from "./api-dependencies.js"
import { type RouteDefinition } from "./route-definition.js"
import { type RouteRequest } from "./route-request.js"
import { type PageRequest } from "../workspace/page-request.js"

function buildRouteRequest(
  deps: ApiDependencies,
  definition: RouteDefinition,
  c: Context,
): RouteRequest {
  return {
    context: c,
    userId: (): Promise<Result<number, HttpProblem>> => requireUserId(deps, c),
    caller: (): Promise<Result<CallerIdentity, HttpProblem>> => requireCaller(deps, c),
    optionalUserId: (): Promise<Result<number | undefined, HttpProblem>> => optionalUserId(deps, c),
    jsonBody: (): Promise<Result<unknown, HttpProblem>> =>
      readJsonBody(c, definition.bodyLimit ?? MAX_BODY_BYTES),
    page: (): Result<PageRequest, HttpProblem> => readPageRequest(c),
    pathId: (name: string): number | undefined => readPathId(c.req.param(name)),
    clientKey: (): string => clientKey(c),
  }
}

// Mount order decides between a literal segment and a parameter
// segment at the same position (Hono matches in registration order
// there), so definitions mount literal-first, segment by segment:
// /api/v1/script-alerts/conditions must precede
// /api/v1/script-alerts/:id or the literal is captured as an id. The
// sort is deterministic, so the mount sequence never depends on the
// order definitions were discovered in.
function mountOrderKey(path: string): string {
  return path
    .split("/")
    .map((segment) => (segment.startsWith(":") ? `1${segment}` : `0${segment}`))
    .join("/")
}

// Mounts every discovered route definition on the app. The guards are
// NOT run here: several routes resolve their path ids before
// authenticating, and running a guard first would swap a 404 for a 401.
// A definition's `auth` field declares which facade call its handler
// makes instead.
export function registerRoutes(
  app: Hono,
  ctx: RouteContext,
  definitions: readonly RouteDefinition[],
): void {
  const deps = ctx.deps
  const seen = new Set<string>()
  const sorted = [...definitions].sort((a, b) => {
    const keyA = mountOrderKey(a.path)
    const keyB = mountOrderKey(b.path)
    return keyA === keyB ? a.method.localeCompare(b.method) : keyA.localeCompare(keyB)
  })
  for (const definition of sorted) {
    const key = `${definition.method} ${definition.path}`
    if (seen.has(key)) {
      throw new Error(`Duplicate route definition: ${key}`)
    }
    seen.add(key)
    const handler = async (c: Context): Promise<Response> =>
      resultResponse(c, await definition.handler(ctx, buildRouteRequest(deps, definition, c)))
    switch (definition.method) {
      case "get":
        app.get(definition.path, handler)
        break
      case "post":
        app.post(definition.path, handler)
        break
      case "put":
        app.put(definition.path, handler)
        break
      case "patch":
        app.patch(definition.path, handler)
        break
      case "delete":
        app.delete(definition.path, handler)
        break
    }
  }
}
