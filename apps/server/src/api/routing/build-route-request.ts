import type { Context } from 'hono'
import type { Result } from 'super-result'

import { type HttpProblem } from '../../http/http-problem.js'
import { type PageRequest } from '../../workspace/page-request.interface.js'
import { type ApiDependencies } from '../api-dependencies.interface.js'
import { clientKey, optionalUserId, requireCaller, requireUserId } from '../auth-guards.js'
import { type CallerIdentity } from '../caller-identity.interface.js'
import { MAX_BODY_BYTES, readJsonBody, readPageRequest, readPathId } from '../request-readers.js'
import { type RouteRequest } from '../route-request.interface.js'
import { type RouteMetadata } from './route-metadata.interface.js'

// The per-request facade, bound to this request and to the route's
// declared body limit. The guard and reader calls a handler makes
// through it are the same functions the inline handlers called.
export function buildRouteRequest(
  deps: ApiDependencies,
  metadata: RouteMetadata,
  c: Context,
): RouteRequest {
  return {
    context: c,
    userId: (): Promise<Result<number, HttpProblem>> => requireUserId(deps, c),
    caller: (): Promise<Result<CallerIdentity, HttpProblem>> => requireCaller(deps, c),
    optionalUserId: (): Promise<Result<number | undefined, HttpProblem>> => optionalUserId(deps, c),
    jsonBody: (): Promise<Result<unknown, HttpProblem>> =>
      readJsonBody(c, metadata.bodyLimit ?? MAX_BODY_BYTES),
    page: (): Result<PageRequest, HttpProblem> => readPageRequest(c),
    pathId: (name: string): number | undefined => readPathId(c.req.param(name)),
    clientKey: (): string => clientKey(c),
  }
}
