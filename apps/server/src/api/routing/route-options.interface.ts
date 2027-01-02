import { type RouteAuth } from './route-auth.type.js'

/** What a route decorator declares besides method and path: the facade
 * guard the handler uses and, for body-reading routes, the byte limit
 * the request facade enforces. */
export interface RouteOptions {
  readonly auth: RouteAuth
  readonly bodyLimit?: number
}
