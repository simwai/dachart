import type { Context } from 'hono'
import type { Result } from 'super-result'

import { HttpProblem } from '../http/http-problem.js'
import { type ProblemDetails } from '../http/problem-details.interface.js'

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

export function problemResponse(c: Context, problem: ProblemDetails): Response {
  return new Response(JSON.stringify(problem), {
    status: problem.status,
    headers: { 'content-type': 'application/problem+json' },
  })
}

/**
 * The single responder for the route layer: every handler returns a
 * Result, and this is the one place an Err becomes the problem+json
 * body, so the wire shape of a failure is decided exactly once.
 */
export function resultResponse(c: Context, result: Result<Response, HttpProblem>): Response {
  return result.ok ? result.value : problemResponse(c, result.error.toProblem(c.req.path))
}

export function notFoundProblem(c: Context): HttpProblem {
  return new HttpProblem(404, 'Not Found', `No route for ${c.req.method} ${c.req.path}.`)
}
