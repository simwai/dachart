import { type Result } from 'super-result'
import { type HttpProblem } from '../../http/http-problem.js'
import { type RouteContext } from '../route-context.interface.js'
import { type RouteRequest } from '../route-request.interface.js'

export type RouteHandler = (
  ctx: RouteContext,
  route: RouteRequest,
) => Promise<Result<Response, HttpProblem>> | Result<Response, HttpProblem>
