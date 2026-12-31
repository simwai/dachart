import { err, from, ok, type Result } from "super-result"
import type { z } from "zod"

import { problemBodySchema } from "@dachart/shared/api-types.js"

// The one place the API base is decided: the same-origin path the
// server mounts, unless a build serves the web app apart from the
// API and points it at an absolute base via VITE_API_BASE (e.g.
// "https://api.example.com/api/v1"). Callers pass resource paths
// only ("/alerts"); every helper below composes the full URL.
const configuredBase: string | undefined = import.meta.env.VITE_API_BASE
const API_BASE = (
  configuredBase === undefined || configuredBase === "" ? "/api/v1" : configuredBase
).replace(/\/+$/, "")

/** Compose a resource path ("/alerts") with the configured API base. */
export function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`
}

async function parseProblem(response: Response): Promise<Error> {
  const body = await from(response.json())
  if (body.ok) {
    const parsed = problemBodySchema.safeParse(body.value)
    if (parsed.success) {
      return new Error(
        parsed.data.detail ?? parsed.data.title ?? `request failed with ${response.status}`,
      )
    }
  }
  return new Error(`request failed with ${response.status}`)
}

/**
 * Resolves a fresh access token after a 401, or undefined when the
 * session cannot be renewed. Registered by the auth store: the client
 * itself must not import the store, or the two would depend on each
 * other in a circle.
 */
export type UnauthorizedHandler = () => Promise<string | undefined>

let _unauthorizedHandler: UnauthorizedHandler | undefined

export function setUnauthorizedHandler(handler: UnauthorizedHandler | undefined): void {
  _unauthorizedHandler = handler
}

async function renewToken(
  token: string | undefined,
  retried: boolean,
): Promise<string | undefined> {
  if (token === undefined || retried || _unauthorizedHandler === undefined) {
    return undefined
  }
  return _unauthorizedHandler()
}

async function request<S extends z.ZodType>(
  path: string,
  init: RequestInit,
  schema: S,
  token?: string,
  retried = false,
): Promise<Result<z.infer<S>, Error>> {
  const headers = new Headers(init.headers)
  if (!headers.has("content-type")) {
    headers.set("content-type", "application/json")
  }
  if (token !== undefined) {
    headers.set("authorization", `Bearer ${token}`)
  }
  const fetched = await from(fetch(apiUrl(path), { ...init, headers }))
  if (!fetched.ok) {
    return err(fetched.error)
  }
  const response = fetched.value
  if (response.status === 401) {
    // One silent renewal and one retry: a second 401 is a real answer,
    // not a reason to loop against the refresh endpoint.
    const renewed = await renewToken(token, retried)
    if (renewed !== undefined) {
      return request(path, init, schema, renewed, true)
    }
  }
  if (!response.ok) {
    return err(await parseProblem(response))
  }
  const body = await from(response.json())
  if (!body.ok) {
    return err(new Error("response was not valid JSON"))
  }
  const parsed = schema.safeParse(body.value)
  if (!parsed.success) {
    return err(new Error("response did not match the expected shape"))
  }
  return ok(parsed.data)
}

export function getJson<S extends z.ZodType>(
  path: string,
  schema: S,
  token?: string,
): Promise<Result<z.infer<S>, Error>> {
  return request(path, { method: "GET" }, schema, token)
}

export function postJson<S extends z.ZodType>(
  path: string,
  body: unknown,
  schema: S,
  token?: string,
): Promise<Result<z.infer<S>, Error>> {
  return request(path, { method: "POST", body: JSON.stringify(body) }, schema, token)
}

export function putJson<S extends z.ZodType>(
  path: string,
  body: unknown,
  schema: S,
  token: string,
): Promise<Result<z.infer<S>, Error>> {
  return request(path, { method: "PUT", body: JSON.stringify(body) }, schema, token)
}

export function patchJson<S extends z.ZodType>(
  path: string,
  body: unknown,
  schema: S,
  token: string,
): Promise<Result<z.infer<S>, Error>> {
  return request(path, { method: "PATCH", body: JSON.stringify(body) }, schema, token)
}

async function deleteRequest(
  path: string,
  token: string,
  retried: boolean,
): Promise<Result<void, Error>> {
  const headers: Record<string, string> = { authorization: `Bearer ${token}` }
  const fetched = await from(fetch(apiUrl(path), { method: "DELETE", headers }))
  if (!fetched.ok) {
    return err(fetched.error)
  }
  if (fetched.value.status === 401) {
    const renewed = await renewToken(token, retried)
    if (renewed !== undefined) {
      return deleteRequest(path, renewed, true)
    }
  }
  if (!fetched.value.ok) {
    return err(await parseProblem(fetched.value))
  }
  return ok(undefined)
}

/** DELETE with a 204 (empty) success body. */
export function deleteJson(path: string, token: string): Promise<Result<void, Error>> {
  return deleteRequest(path, token, false)
}

async function textRequest(
  path: string,
  token: string,
  retried: boolean,
): Promise<Result<{ text: string; filename: string | undefined }, Error>> {
  const headers: Record<string, string> = { authorization: `Bearer ${token}` }
  const fetched = await from(fetch(apiUrl(path), { method: "GET", headers }))
  if (!fetched.ok) {
    return err(fetched.error)
  }
  const response = fetched.value
  if (response.status === 401) {
    const renewed = await renewToken(token, retried)
    if (renewed !== undefined) {
      return textRequest(path, renewed, true)
    }
  }
  if (!response.ok) {
    return err(await parseProblem(response))
  }
  const body = await from(response.text())
  if (!body.ok) {
    return err(body.error)
  }
  const disposition = response.headers.get("content-disposition")
  const filename = /filename="([^"]+)"/.exec(disposition ?? "")?.[1]
  return ok({ text: body.value, filename })
}

/** GET a text body (e.g. a CSV export) with its download filename. */
export function getText(
  path: string,
  token: string,
): Promise<Result<{ text: string; filename: string | undefined }, Error>> {
  return textRequest(path, token, false)
}

/** POST whose success body is empty (204), e.g. logout. */
export async function postNoContent(path: string): Promise<Result<void, Error>> {
  const fetched = await from(fetch(apiUrl(path), { method: "POST" }))
  if (!fetched.ok) {
    return err(fetched.error)
  }
  if (!fetched.value.ok) {
    return err(await parseProblem(fetched.value))
  }
  return ok(undefined)
}
