// Error bodies never carry stack traces, internal paths, or secrets.
export interface ProblemDetails {
  readonly type: string
  readonly title: string
  readonly status: number
  readonly detail: string
  readonly instance: string
}
