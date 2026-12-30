import type { Context } from "hono"
import { err, ok, type Result } from "super-result"

import { REFRESH_TOKEN_TTL_SECONDS } from "../auth/refresh-token.js"
import { verifyAccessToken } from "../auth/token.js"
import { HttpProblem } from "../http-problem.js"
import { isApiToken } from "../mcp/api-token.js"
import { type ApiDependencies } from "./api-dependencies.js"

// The refresh cookie is scoped to the auth routes: it rides along only
// where it is used, never on data requests.
const REFRESH_COOKIE_NAME = "dachart_refresh"
const REFRESH_COOKIE_PATH = "/api/v1/auth"

// The cookie header is attached to the returned Response directly:
// handlers here build their own Response objects, and headers set on the
// Hono context do not merge into those.
export function withRefreshCookie(response: Response, refreshToken: string): Response {
  response.headers.append(
    "set-cookie",
    `${REFRESH_COOKIE_NAME}=${refreshToken}; Path=${REFRESH_COOKIE_PATH}; ` +
      `Max-Age=${REFRESH_TOKEN_TTL_SECONDS}; HttpOnly; Secure; SameSite=Lax`,
  )
  return response
}

export function withClearedRefreshCookie(response: Response): Response {
  response.headers.append(
    "set-cookie",
    `${REFRESH_COOKIE_NAME}=; Path=${REFRESH_COOKIE_PATH}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
  )
  return response
}

export function readRefreshCookie(c: Context): string | undefined {
  const header = c.req.header("cookie")
  if (header === undefined) {
    return undefined
  }
  for (const part of header.split(";")) {
    const trimmed = part.trim()
    if (trimmed.startsWith(`${REFRESH_COOKIE_NAME}=`)) {
      const value = trimmed.slice(REFRESH_COOKIE_NAME.length + 1)
      return value === "" ? undefined : value
    }
  }
  return undefined
}

/**
 * The sender of a request that may or may not carry a session (the
 * feedback endpoint): a present bearer token must verify, an absent
 * one simply means a signed-out sender.
 */
export async function optionalUserId(
  deps: ApiDependencies,
  c: Context,
): Promise<Result<number | undefined, HttpProblem>> {
  const header = c.req.header("authorization")
  if (header === undefined) {
    return ok(undefined)
  }
  if (!header.startsWith("Bearer ")) {
    return err(new HttpProblem(401, "Invalid Token", "The access token is invalid or expired."))
  }
  const verified = await verifyAccessToken(deps.jwtSecret, header.slice("Bearer ".length))
  if (!verified.ok) {
    return err(new HttpProblem(401, "Invalid Token", "The access token is invalid or expired."))
  }
  return ok(verified.value)
}

export function clientKey(c: Context): string {
  // Behind the production proxy the first forwarded address is the
  // client; in direct development traffic every request shares the
  // fallback bucket, which only makes the limiter stricter.
  const forwarded = c.req.header("x-forwarded-for")
  const first = forwarded?.split(",")[0]?.trim()
  return first !== undefined && first !== "" ? first : "direct"
}

export async function requireUserId(
  deps: ApiDependencies,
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

export interface CallerIdentity {
  readonly userId: number
  /** True when the caller authenticated with an MCP API token, not a session. */
  readonly viaApiToken: boolean
}

// Read and MCP write routes accept either credential: the browser's
// session token or a dedicated API token. The distinction is kept
// because destructive routes (deleting results, managing tokens) stay
// session-only -- a leaked API token must not be able to erase the
// record it was created to write into.
export async function requireCaller(
  deps: ApiDependencies,
  c: Context,
): Promise<Result<CallerIdentity, HttpProblem>> {
  const header = c.req.header("authorization")
  if (header === undefined || !header.startsWith("Bearer ")) {
    return err(new HttpProblem(401, "Missing Token", "An Authorization bearer token is required."))
  }
  const credential = header.slice("Bearer ".length)
  if (isApiToken(credential)) {
    const userId = await deps.apiTokenService.authenticate(credential)
    if (userId === undefined) {
      return err(new HttpProblem(401, "Invalid Token", "The API token is invalid or revoked."))
    }
    return ok({ userId, viaApiToken: true })
  }
  const verified = await verifyAccessToken(deps.jwtSecret, credential)
  if (!verified.ok) {
    return err(new HttpProblem(401, "Invalid Token", "The access token is invalid or expired."))
  }
  return ok({ userId: verified.value, viaApiToken: false })
}
