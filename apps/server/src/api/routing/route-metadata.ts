import 'reflect-metadata'

import { type RouteMetadata } from './route-metadata.interface.js'

const ROUTE_METADATA_KEY = 'dachart:route-metadata'

// Decorators run while the controller module loads, before any request
// exists: they only record the route table on the prototype, so the
// table is complete before the first handler is ever resolved.
export function defineRouteMetadata(target: object, metadata: RouteMetadata): void {
  const existing = readRouteMetadata(target)
  Reflect.defineMetadata(ROUTE_METADATA_KEY, [...existing, metadata], target)
}

export function readRouteMetadata(target: object): readonly RouteMetadata[] {
  const stored: unknown = Reflect.getOwnMetadata(ROUTE_METADATA_KEY, target)
  return Array.isArray(stored) ? (stored as RouteMetadata[]) : []
}
