import { type HttpProblem } from '../http/http-problem.js'
import { type PageRequest } from '../workspace/page-request.interface.js'
import { type CallerIdentity } from './caller-identity.interface.js'
import { type Context } from 'hono'
import { type Result } from 'super-result'

/** The per-request facade a route handler works through. The guard and
 * reader calls a handler makes through it are the same functions the
 * inline handlers called, bound to this request and to the route's
 * declared body limit. Every fallible call returns a Result whose Err
 * the handler passes straight back; the mounter's responder turns it
 * into the problem response. */
export interface RouteRequest {
  readonly context: Context
  userId(): Promise<Result<number, HttpProblem>>
  caller(): Promise<Result<CallerIdentity, HttpProblem>>
  optionalUserId(): Promise<Result<number | undefined, HttpProblem>>
  jsonBody(): Promise<Result<unknown, HttpProblem>>
  page(): Result<PageRequest, HttpProblem>
  pathId(name: string): number | undefined
  clientKey(): string
}
