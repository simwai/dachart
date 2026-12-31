import { Hono, type Context } from "hono"

import {
  createPaperInstanceRequestSchema,
  updatePaperInstanceRequestSchema,
} from "@dachart/shared/paper.js"
import { err, ok, type Result } from "super-result"

import { verifyAccessToken } from "../auth/token.js"
import { problemFromUnknown } from "../errors.js"
import { HttpProblem } from "../http-problem.js"
import { type ProblemDetails } from "../problem-details.js"
import type { PaperService } from "./paper-service.js"

export interface PaperHttpDependencies {
  readonly service: PaperService
  readonly jwtSecret: string
  /** Wall-clock start of this process; the health line reports an
   * interruption honestly instead of pretending continuity. */
  readonly startedAtMs: number
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

function problemResponse(c: Context, problem: ProblemDetails): Response {
  return new Response(JSON.stringify(problem), {
    status: problem.status,
    headers: { "content-type": "application/problem+json" },
  })
}

async function requireUserId(
  deps: PaperHttpDependencies,
  c: Context,
): Promise<Result<number, HttpProblem>> {
  const header = c.req.header("authorization")
  if (header === undefined || !header.startsWith("Bearer ")) {
    return err(new HttpProblem(401, "Missing Token", "An Authorization bearer token is required."))
  }
  const verified = await verifyAccessToken(deps.jwtSecret, header.slice("Bearer ".length))
  if (!verified.ok) {
    return err(new HttpProblem(401, "Invalid Token", "The access token is invalid or expired."))
  }
  return ok(verified.value)
}

const MAX_BODY_BYTES = 65_536

async function readJsonBody(c: Context): Promise<Result<unknown, HttpProblem>> {
  const text = await c.req.text()
  if (text.length > MAX_BODY_BYTES) {
    return err(new HttpProblem(413, "Body Too Large", "The request body exceeds the size limit."))
  }
  try {
    return ok(JSON.parse(text) as unknown)
  } catch {
    return err(new HttpProblem(400, "Invalid JSON", "The request body is not valid JSON."))
  }
}

export function createPaperApp(deps: PaperHttpDependencies): Hono {
  const app = new Hono()

  app.onError((error, c) => problemResponse(c, problemFromUnknown(error, c.req.path)))
  app.notFound((c) =>
    problemResponse(
      c,
      new HttpProblem(404, "Not Found", `No route for ${c.req.method} ${c.req.path}.`).toProblem(
        c.req.path,
      ),
    ),
  )

  app.get("/health", () =>
    jsonResponse(200, { status: "ok", service: "dachart-paper", startedAtMs: deps.startedAtMs }),
  )

  app.post("/api/v1/paper/instances", async (c) => {
    const userIdResult = await requireUserId(deps, c)
    if (!userIdResult.ok) {
      return problemResponse(c, userIdResult.error.toProblem(c.req.path))
    }
    const userId = userIdResult.value
    const bodyResult = await readJsonBody(c)
    if (!bodyResult.ok) {
      return problemResponse(c, bodyResult.error.toProblem(c.req.path))
    }
    const parsed = createPaperInstanceRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return problemResponse(
        c,
        new HttpProblem(
          400,
          "Invalid Body",
          "Expected a JSON object with a scriptId, symbolId, source, timeframe and optional inputs and properties.",
        ).toProblem(c.req.path),
      )
    }
    const result = await deps.service.create(userId, parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(201, result.value)
  })

  app.get("/api/v1/paper/instances", async (c) => {
    const userIdResult = await requireUserId(deps, c)
    if (!userIdResult.ok) {
      return problemResponse(c, userIdResult.error.toProblem(c.req.path))
    }
    const userId = userIdResult.value
    const { instances, aggregates } = await deps.service.list(userId)
    return jsonResponse(200, {
      data: instances,
      aggregates,
      service: { status: "running", sinceMs: deps.startedAtMs },
    })
  })

  app.get("/api/v1/paper/instances/:id", async (c) => {
    const userIdResult = await requireUserId(deps, c)
    if (!userIdResult.ok) {
      return problemResponse(c, userIdResult.error.toProblem(c.req.path))
    }
    const userId = userIdResult.value
    const result = await deps.service.detail(userId, c.req.param("id"))
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, result.value)
  })

  app.get("/api/v1/paper/instances/:id/export.csv", async (c) => {
    const userIdResult = await requireUserId(deps, c)
    if (!userIdResult.ok) {
      return problemResponse(c, userIdResult.error.toProblem(c.req.path))
    }
    const userId = userIdResult.value
    const result = await deps.service.exportCsv(userId, c.req.param("id"))
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return new Response(result.value.content, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${result.value.filename}"`,
      },
    })
  })

  app.patch("/api/v1/paper/instances/:id", async (c) => {
    const userIdResult = await requireUserId(deps, c)
    if (!userIdResult.ok) {
      return problemResponse(c, userIdResult.error.toProblem(c.req.path))
    }
    const userId = userIdResult.value
    const bodyResult = await readJsonBody(c)
    if (!bodyResult.ok) {
      return problemResponse(c, bodyResult.error.toProblem(c.req.path))
    }
    const parsed = updatePaperInstanceRequestSchema.safeParse(bodyResult.value)
    if (!parsed.success) {
      return problemResponse(
        c,
        new HttpProblem(
          400,
          "Invalid Body",
          "Expected a JSON object with optional inputs and properties.",
        ).toProblem(c.req.path),
      )
    }
    const result = await deps.service.update(userId, c.req.param("id"), parsed.data)
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return jsonResponse(200, result.value)
  })

  // Resume is start() seen from a paused instance: the service logs
  // the resumed event, so the two routes share one implementation.
  for (const action of ["start", "pause", "resume", "stop"] as const) {
    app.post(`/api/v1/paper/instances/:id/${action}`, async (c) => {
      const userIdResult = await requireUserId(deps, c)
      if (!userIdResult.ok) {
        return problemResponse(c, userIdResult.error.toProblem(c.req.path))
      }
      const userId = userIdResult.value
      const result = await deps.service[action === "resume" ? "start" : action](
        userId,
        c.req.param("id"),
      )
      if (!result.ok) {
        return problemResponse(c, result.error.toProblem(c.req.path))
      }
      return jsonResponse(200, result.value)
    })
  }

  app.delete("/api/v1/paper/instances/:id", async (c) => {
    const userIdResult = await requireUserId(deps, c)
    if (!userIdResult.ok) {
      return problemResponse(c, userIdResult.error.toProblem(c.req.path))
    }
    const userId = userIdResult.value
    const result = await deps.service.remove(userId, c.req.param("id"))
    if (!result.ok) {
      return problemResponse(c, result.error.toProblem(c.req.path))
    }
    return new Response(null, { status: 204 })
  })

  return app
}
