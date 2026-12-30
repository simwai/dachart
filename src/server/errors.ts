// Error bodies never carry stack traces, internal paths, or secrets.
export interface ProblemDetails {
  readonly type: string
  readonly title: string
  readonly status: number
  readonly detail: string
  readonly instance: string
}

/**
 * An HTTP failure as a value, not an exception: services, guards and
 * readers return it inside an Err, and the one responder in
 * http-problem.ts turns it into the problem+json body. It deliberately
 * does not extend Error, so it cannot be thrown by habit.
 */
export class HttpProblem {
  readonly status: number
  readonly title: string
  readonly detail: string

  constructor(status: number, title: string, detail: string) {
    this.status = status
    this.title = title
    this.detail = detail
  }

  toProblem(instance: string): ProblemDetails {
    return {
      type: "about:blank",
      title: this.title,
      status: this.status,
      detail: this.detail,
      instance,
    }
  }
}

export function problemFromUnknown(_error: unknown, instance: string): ProblemDetails {
  // The safety net behind the Result flow: only the truly unexpected
  // (a library throwing past a boundary) lands here, and it always
  // reads as the same 500 problem.
  return {
    type: "about:blank",
    title: "Internal Server Error",
    status: 500,
    detail: "An unexpected error occurred.",
    instance,
  }
}
