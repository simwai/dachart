import type { Context, Hono } from 'hono'

import { resultResponse } from '../http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { buildRouteRequest } from './build-route-request.js'
import { type RouteHandler } from './route-handler.type.js'
import { type RouteTableEntry } from './route-table-entry.interface.js'
import { type ControllerClass } from './controller-class.type.js'
import { scanControllers } from './scan-controllers.js'

// Mount order decides between a literal segment and a parameter
// segment at the same position (Hono matches in registration order
// there), so routes mount literal-first, segment by segment:
// /api/v1/script-alerts/conditions must precede
// /api/v1/script-alerts/:id or the literal is captured as an id. The
// sort is deterministic, so the mount sequence never depends on the
// order controllers were scanned in.
function mountOrderKey(path: string): string {
  return path
    .split('/')
    .map((segment) => (segment.startsWith(':') ? `1${segment}` : `0${segment}`))
    .join('/')
}

// Mounts every scanned controller route on the app. The guards are NOT
// run here: several routes resolve their path ids before
// authenticating, and running a guard first would swap a 404 for a 401.
// A route's `auth` metadata declares which facade call its handler
// makes instead.
//
// Controllers are instantiated lazily: the scan only reads metadata
// off the prototypes, and each class is constructed when the first
// request for one of its routes arrives, then cached for the process
// lifetime (controllers hold no per-request state; everything request-
// scoped arrives through the facade).
export function mountRoutes(
  app: Hono,
  ctx: RouteContext,
  classes: readonly ControllerClass[],
): void {
  const deps = ctx.deps
  const entries = scanControllers(classes)
  const seen = new Set<string>()
  const sorted = [...entries].sort((a, b) => {
    const keyA = mountOrderKey(a.metadata.path)
    const keyB = mountOrderKey(b.metadata.path)
    return keyA === keyB
      ? a.metadata.method.localeCompare(b.metadata.method)
      : keyA.localeCompare(keyB)
  })
  const instances = new Map<ControllerClass, object>()
  const resolveInstance = (controllerClass: ControllerClass): object => {
    const cached = instances.get(controllerClass)
    if (cached !== undefined) {
      return cached
    }
    const instance = new controllerClass()
    instances.set(controllerClass, instance)
    return instance
  }
  const mount = (entry: RouteTableEntry): void => {
    const { metadata, controllerClass } = entry
    const key = `${metadata.method} ${metadata.path}`
    if (seen.has(key)) {
      throw new Error(`Duplicate route definition: ${key}`)
    }
    seen.add(key)
    // The decorator recorded this handler name from the same class, so
    // the prototype check cannot fail in practice; it runs at mount so
    // the request path below can trust the lookup instead of checking
    // on every request.
    const prototypeHandler: unknown = Reflect.get(controllerClass.prototype, metadata.handlerName)
    if (typeof prototypeHandler !== 'function') {
      throw new Error(
        `Route handler missing on controller: ${controllerClass.name}.${metadata.handlerName}`,
      )
    }
    const handler = async (c: Context): Promise<Response> => {
      const instance = resolveInstance(controllerClass)
      const method = Reflect.get(instance, metadata.handlerName) as RouteHandler
      return resultResponse(
        c,
        await method.call(instance, ctx, buildRouteRequest(deps, metadata, c)),
      )
    }
    switch (metadata.method) {
      case 'get':
        app.get(metadata.path, handler)
        break
      case 'post':
        app.post(metadata.path, handler)
        break
      case 'put':
        app.put(metadata.path, handler)
        break
      case 'patch':
        app.patch(metadata.path, handler)
        break
      case 'delete':
        app.delete(metadata.path, handler)
        break
    }
  }
  for (const entry of sorted) {
    mount(entry)
  }
}
