// Browser HTTP client: fetch, wrapped so every call returns a super-result
// Result the caller must handle (no promise .catch, no chaining).
// Non-2xx responses carry RFC 7807 problem+json (type, title, status,
// detail, instance); the detail becomes the error.

import { err, ok, type Result } from "super-result";

/** The RFC 7807 problem body every API error response carries. */
interface ProblemBody {
  readonly type?: string;
  readonly title?: string;
  readonly status?: number;
  readonly detail?: string;
  readonly instance?: string;
}

async function parseProblem(response: Response): Promise<Error> {
  try {
    const body = (await response.json()) as ProblemBody;
    return new Error(body.detail ?? body.title ?? `request failed with ${response.status}`);
  } catch {
    return new Error(`request failed with ${response.status}`);
  }
}

async function request<T>(
  path: string,
  init: RequestInit,
  token?: string,
): Promise<Result<T, Error>> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token !== undefined) {
    headers["authorization"] = `Bearer ${token}`;
  }
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch (error) {
    return err(error instanceof Error ? error : new Error("network request failed"));
  }
  if (!response.ok) {
    return err(await parseProblem(response));
  }
  try {
    return ok((await response.json()) as T);
  } catch {
    return err(new Error("response was not valid JSON"));
  }
}

export function getJson<T>(path: string, token: string): Promise<Result<T, Error>> {
  return request<T>(path, { method: "GET" }, token);
}

export function postJson<T>(
  path: string,
  body: unknown,
  token?: string,
): Promise<Result<T, Error>> {
  return request<T>(path, { method: "POST", body: JSON.stringify(body) }, token);
}

export function putJson<T>(path: string, body: unknown, token: string): Promise<Result<T, Error>> {
  return request<T>(path, { method: "PUT", body: JSON.stringify(body) }, token);
}

/** DELETE with a 204 (empty) success body. */
export async function deleteJson(path: string, token: string): Promise<Result<void, Error>> {
  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  let response: Response;
  try {
    response = await fetch(path, { method: "DELETE", headers });
  } catch (error) {
    return err(error instanceof Error ? error : new Error("network request failed"));
  }
  if (!response.ok) {
    return err(await parseProblem(response));
  }
  return ok(undefined);
}
