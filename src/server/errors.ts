// Error bodies never carry stack traces, internal paths, or secrets.
export interface ProblemDetails {
  readonly type: string
  readonly title: string
  readonly status: number
  readonly detail: string
  readonly instance: string
}

export class HttpProblem extends Error {
  readonly status: number
  readonly title: string

  constructor(status: number, title: string, detail: string) {
    super(detail)
    this.name = "HttpProblem"
    this.status = status
    this.title = title
  }

  toProblem(instance: string): ProblemDetails {
    return {
      type: "about:blank",
      title: this.title,
      status: this.status,
      detail: this.message,
      instance,
    }
  }
}

export function problemFromUnknown(error: unknown, instance: string): ProblemDetails {
  if (error instanceof HttpProblem) {
    return error.toProblem(instance)
  }
  return {
    type: "about:blank",
    title: "Internal Server Error",
    status: 500,
    detail: "An unexpected error occurred.",
    instance,
  }
}
