import 'reflect-metadata'

import { type Result } from 'super-result'

import { type HttpProblem } from '../../http/http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'

export type RouteAuth = 'public' | 'user' | 'caller'

export type RouteMethod = 'get' | 'post' | 'put' | 'patch' | 'delete'

export type RouteHandler = (
  ctx: RouteContext,
  route: RouteRequest,
) => Promise<Result<Response, HttpProblem>> | Result<Response, HttpProblem>

export interface RouteMetadata {
  readonly method: RouteMethod
  readonly path: string
  /** Which facade guard the handler uses. Declared as data so the route
   * inventory shows a route's requirement at a glance; the mounter
   * deliberately does not run it (see mount-routes.ts). */
  readonly auth: RouteAuth
  readonly bodyLimit?: number
  readonly handlerName: string
}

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
