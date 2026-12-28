import { from } from "super-result"
import { z } from "zod"

// The API answers errors as RFC 7807 problem bodies; surfacing the
// title and detail (never a stack or a raw dump) is what makes a failed
// tool call actionable for the calling model.
const problemBodySchema = z.object({
  title: z.string().optional(),
  detail: z.string().optional(),
  status: z.number().optional(),
})

export class DaChartApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = "DaChartApiError"
    this.status = status
  }
}

export class DaChartClient {
  private readonly _baseUrl: string
  private readonly _token: string

  constructor(baseUrl: string, token: string) {
    this._baseUrl = baseUrl.replace(/\/+$/, "")
    this._token = token
  }

  async get(path: string): Promise<unknown> {
    return this._request("GET", path, undefined)
  }

  async post(path: string, body: unknown): Promise<unknown> {
    return this._request("POST", path, body)
  }

  async delete(path: string): Promise<unknown> {
    return this._request("DELETE", path, undefined)
  }

  private async _request(method: string, path: string, body: unknown): Promise<unknown> {
    const fetched = await from(
      fetch(`${this._baseUrl}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${this._token}`,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    )
    if (!fetched.ok) {
      throw new DaChartApiError(
        0,
        `DaChart API unreachable at ${this._baseUrl}: ${fetched.error.message}`,
      )
    }
    const response = fetched.value
    const text = await from(response.text())
    const rawText = text.ok ? text.value : ""
    if (!response.ok) {
      const parsed = problemBodySchema.safeParse(parseJson(rawText))
      if (parsed.success && (parsed.data.detail ?? parsed.data.title)) {
        throw new DaChartApiError(
          response.status,
          `${parsed.data.title ?? "Request failed"}: ${parsed.data.detail ?? ""}`.trim(),
        )
      }
      throw new DaChartApiError(response.status, `DaChart API answered HTTP ${response.status}.`)
    }
    if (rawText === "") {
      return undefined
    }
    const parsed = parseJson(rawText)
    if (parsed === undefined) {
      throw new DaChartApiError(response.status, "DaChart API answered with a non-JSON body.")
    }
    return parsed
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}
