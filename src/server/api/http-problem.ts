import type { Context } from "hono"

import { HttpProblem, type ProblemDetails } from "../errors.js"

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

export function problemResponse(c: Context, problem: ProblemDetails): Response {
  return new Response(JSON.stringify(problem), {
    status: problem.status,
    headers: { "content-type": "application/problem+json" },
  })
}

export function notFoundProblem(c: Context): HttpProblem {
  return new HttpProblem(404, "Not Found", `No route for ${c.req.method} ${c.req.path}.`)
}
