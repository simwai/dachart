import { type RouteAuth } from './route-auth.type.js'
import { type RouteMethod } from './route-method.type.js'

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
