import { type ApiDependencies } from './api-dependencies.interface.js'

import { type RouteLimiters } from './route-limiters.interface.js'

/** What a route handler receives besides the per-request facade: the
 * composition root's dependencies and shared process state. Helper
 * functions are imported from their modules (http-problem,
 * request-readers, wire-mappers), not re-served through this object. */
export interface RouteContext {
  readonly deps: ApiDependencies
  readonly limiters: RouteLimiters
}
